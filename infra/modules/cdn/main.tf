# CloudFront, ACM and Route53.
#
# **Caching is DISABLED, and that is the correct configuration rather
# than a limitation.** 1 of this API's 11 routes is safely cacheable and
# it is the health check: everything else requires a Bearer token, and
# a cached authenticated response is a cross-teacher data leak -- the
# exact risk this project names as its top one.
#
# So what does CloudFront earn at USD 0.00 on the permanent free tier
# (1 TB and 10M requests/month, which 100 teachers will not approach)?
#
#   * **Free TLS.** An ACM certificate costs nothing with CloudFront.
#     On Lightsail alone it is certbot plus a renewal cron nobody
#     checks until it has already expired.
#   * **A stable hostname.** The origin IP can be replaced without a
#     DNS change, which is what makes "redeploy the previous tag" a
#     rollback rather than a migration.
#   * **TLS 1.2 minimum, enforced at the edge** for every client.
#   * **Shield Standard**, included, against L3/L4 floods.
#   * **Caching becomes available later without re-architecture** --
#     when U6 ships marksheets or any static asset arrives, it is a
#     cache-policy change rather than a new component.
#
# That last point has now happened once: the web client is served from
# a private bucket under /ui/ on this same distribution, with its own
# cached behaviours (web.tf). The API's default behaviour is unchanged
# and still caches nothing.

terraform {
  required_providers {
    aws = {
      source                = "hashicorp/aws"
      version               = "~> 5.70"
      configuration_aliases = [aws.us_east_1]
    }
  }
}

# **The zone is PASSED IN, not looked up.** The caller creates it, and
# a data-source lookup here would race that creation: on a first apply
# the zone does not exist yet when the lookup runs, and Terraform
# fails with "no matching Route53Zone found" rather than ordering
# itself. Taking the id as an input makes the dependency explicit.

locals {
  api_fqdn = "${var.api_subdomain}.${var.domain_name}"

  # **CloudFront refuses an IP as an origin**, with
  # `InvalidArgument: The parameter origin name cannot be an IP
  # address`. So the origin is named by a DNS record pointing at the
  # host, and CloudFront is given that name.
  origin_fqdn = "${var.origin_subdomain}.${var.domain_name}"
}

# **us-east-1, always.** CloudFront reads its certificate from there
# whatever region everything else runs in, and a certificate in the
# wrong region fails at association with a message that does not say
# so.
resource "aws_acm_certificate" "api" {
  provider = aws.us_east_1

  domain_name = local.api_fqdn
  # The web client's own hostname, when it has one, on the same
  # certificate: a distribution takes exactly one. Adding or renaming it
  # REPLACES the certificate, which create_before_destroy makes safe --
  # the new one is issued and attached before the old one goes.
  subject_alternative_names = local.ui_fqdn == "" ? [] : [local.ui_fqdn]
  validation_method         = "DNS"

  lifecycle {
    # Replace before destroying: deleting a certificate still attached
    # to a distribution takes the API down for the length of the
    # replacement.
    create_before_destroy = true
  }
}

resource "aws_route53_record" "acm_validation" {
  for_each = {
    for option in aws_acm_certificate.api.domain_validation_options :
    option.domain_name => {
      name   = option.resource_record_name
      record = option.resource_record_value
      type   = option.resource_record_type
    }
  }

  zone_id         = var.zone_id
  name            = each.value.name
  type            = each.value.type
  records         = [each.value.record]
  ttl             = 60
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "api" {
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for r in aws_route53_record.acm_validation : r.fqdn]
}

# The secret CloudFront sends to the origin. Managed as its own
# resource so the header name is in one place and the value comes from
# the app module -- the origin and the CDN cannot disagree about it.
# **The origin record is NOT here any more.** The instance writes it
# itself at boot, because an ASG replacement gets a new public IP and
# a Terraform-managed A record would be stale until the next apply.
#
# Terraform owning it would be worse than useless: every apply would
# reset the record to whatever address it last knew, fighting the
# instance that just registered the correct one.
#
# The distribution still points at the NAME, which is stable; only the
# address behind it moves.

resource "aws_cloudfront_distribution" "api" {
  enabled         = true
  comment         = "${var.name_prefix} API"
  aliases         = compact([local.api_fqdn, local.ui_fqdn])
  is_ipv6_enabled = true

  # **PriceClass_100 is not a saving here, it is a latency decision.**
  # The free tier covers this traffic either way. 100 includes
  # North America and Europe but NOT Asia -- which for a Bangladeshi
  # audience would route every request through a distant edge. All is
  # correct for this product.
  price_class = "PriceClass_All"

  origin {
    # The NAME, never an IP: CloudFront rejects an IP as an origin.
    # Taken from the local rather than a resource attribute, since
    # the record is written by the instance and not by Terraform.
    domain_name = local.origin_fqdn
    origin_id   = "shikkhokplus-origin"

    custom_origin_config {
      http_port  = 80
      https_port = 443
      # **https-only**, and the origin must present a REAL certificate.
      #
      # This comment used to read "the origin presents a self-signed
      # certificate which CloudFront does not validate for a custom
      # origin". That is false, and it cost three days of a staging
      # origin that returned 502 to every request while the
      # application behind it was healthy. AWS documents that
      # CloudFront does not support self-signed origin certificates,
      # and that when no name in the certificate matches the origin
      # domain it drops the connection and returns 502.
      #
      # `user_data.sh.tftpl` therefore issues a Let's Encrypt
      # certificate for `local.origin_fqdn` by DNS-01 on every boot.
      # The hop is encrypted and authenticated, which matters because
      # it carries an Authorization header on every authenticated
      # request.
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }

    # What makes "through the CDN only" enforceable on a Lightsail
    # origin. CloudFront's 214 origin-facing CIDRs do not fit in a
    # Lightsail firewall rule (the limit is 5), so a CIDR allowlist is
    # not merely worse here -- it cannot be expressed at all.
    custom_header {
      name  = "X-Origin-Secret"
      value = var.origin_secret
    }
  }

  # The web client's bucket. See web.tf.
  origin {
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_id                = "shikkhokplus-web"
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  # **/v1/admin* is refused at this edge, 404, for every method.** The
  # admin API is reachable only through the admin hostname
  # (modules/admin), which checks the viewer's IP and adds the
  # X-Admin-Edge header; the application refuses an admin route that
  # arrives without that header. Two independent locks: either one alone
  # keeps the admin API off the public API host.
  #
  # First among the ordered behaviours, so it wins over the default (the
  # API, which would otherwise forward it). The target origin is the API
  # only because a behaviour must name one; the viewer-request function
  # answers every request itself, so nothing is ever forwarded. All
  # methods, so a POST gets the same 404 rather than a 403 that admits
  # the path is special.
  #
  # **Not the boundary on its own.** CloudFront matches path patterns
  # case-sensitively and after its own RFC 3986 normalisation; the
  # application's header check is what holds for any spelling of the path
  # that slipped past this pattern.
  ordered_cache_behavior {
    path_pattern           = "/v1/admin*"
    target_origin_id       = "shikkhokplus-origin"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods  = ["GET", "HEAD"]

    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
    compress                 = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.admin_block.arn
    }
  }

  # **/hub* is refused at this edge, 404, for every method.** The public
  # hub is served from the site distribution (modules/site), behind its
  # cache and query-string allowlist. Ahead of the default so the API host
  # cannot be used to reach the hub pages around them. No API route starts
  # with /hub.
  ordered_cache_behavior {
    path_pattern           = "/hub*"
    target_origin_id       = "shikkhokplus-origin"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods  = ["GET", "HEAD"]

    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
    compress                 = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.hub_block.arn
    }
  }

  # **/.well-known/assetlinks.json goes to the bucket**, where the web
  # deploy writes it at the root, beside ui/. Android verifies the app's
  # claim on /ui/hub-report (the hub's "Report this page" link) by fetching
  # exactly this path from the same host, so it must answer here, as JSON,
  # with no redirect. Exactly the one file: nothing else under
  # /.well-known reaches the bucket, and the bucket policy admits only this
  # key besides ui/*. No earlier pattern matches it (/v1/admin*, /hub*), so
  # it is not shadowed. No viewer function: the SPA router would rewrite it.
  ordered_cache_behavior {
    path_pattern           = "/.well-known/assetlinks.json"
    target_origin_id       = "shikkhokplus-web"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD"]
    cached_methods  = ["GET", "HEAD"]

    # The object carries max-age=3600, and the deploy invalidates it.
    cache_policy_id = data.aws_cloudfront_cache_policy.optimized.id
    compress        = true
  }

  # **/ui and /ui/* go to the bucket; everything else stays the API.**
  # Listed before the default, and CloudFront takes the first match, so
  # no API route can be shadowed unless it starts with /ui -- and none
  # does (openapi.json's paths are /v1, /health, /account-deletion and
  # /report).
  #
  # Two behaviours because "/ui/*" does not match "/ui": the bare path
  # is redirected to /ui/ by the function, and must reach it to be.
  dynamic "ordered_cache_behavior" {
    for_each = ["/ui", "/ui/*"]
    content {
      path_pattern           = ordered_cache_behavior.value
      target_origin_id       = "shikkhokplus-web"
      viewer_protocol_policy = "redirect-to-https"

      # Static files: nothing to write, so nothing but reads.
      allowed_methods = ["GET", "HEAD"]
      cached_methods  = ["GET", "HEAD"]

      # Same files for everyone, no cookie, header or query in the key.
      # index.html and sw.js are uploaded no-cache and each deploy
      # invalidates /ui/*, so a release is visible at once.
      cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.web.id
      compress                   = true

      function_association {
        event_type   = "viewer-request"
        function_arn = aws_cloudfront_function.ui_router.arn
      }
    }
  }

  default_cache_behavior {
    target_origin_id       = "shikkhokplus-origin"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods  = ["GET", "HEAD"]

    # CachingDisabled. An AWS-managed policy rather than a hand-rolled
    # one, so "cached nothing" cannot drift into "cached something"
    # through a forgotten TTL.
    cache_policy_id = data.aws_cloudfront_cache_policy.disabled.id

    # AllViewerExceptHostHeader forwards every header, cookie and query
    # string to the origin -- including Authorization, without which no
    # authenticated route works at all. It excludes Host so the origin
    # sees its own hostname rather than the CDN's.
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id

    compress = true

    # Only when the UI has its own hostname: "/" on that hostname goes
    # to /ui/. The API has no route at "/", so no API request changes.
    dynamic "function_association" {
      for_each = aws_cloudfront_function.ui_host_root
      content {
        event_type   = "viewer-request"
        function_arn = function_association.value.arn
      }
    }
  }

  restrictions {
    geo_restriction {
      # No geo restriction. The audience is Bangladeshi but teachers
      # travel, and a restriction that locks out a real user abroad is
      # a support burden for no security gain -- the API is
      # authenticated.
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn = aws_acm_certificate_validation.api.certificate_arn
    ssl_support_method  = "sni-only"
    # TLS 1.2 minimum for every client, enforced at the edge.
    minimum_protocol_version = "TLSv1.2_2021"
  }

  tags = {
    Role = "cdn"
  }
}

# Answers every /v1/admin* request on this distribution 404. See the
# source; tested from functions/admin-block.test.mjs.
resource "aws_cloudfront_function" "admin_block" {
  name    = "${var.name_prefix}-admin-block"
  runtime = "cloudfront-js-2.0"
  comment = "API host: the admin API is served only on the admin hostname"
  publish = true
  code    = file("${path.module}/functions/admin-block.js")
}

# Answers every /hub* request on this distribution 404. See the source;
# tested from functions/hub-block.test.mjs.
resource "aws_cloudfront_function" "hub_block" {
  name    = "${var.name_prefix}-hub-block"
  runtime = "cloudfront-js-2.0"
  comment = "API host: the public hub is served only on the site host"
  publish = true
  code    = file("${path.module}/functions/hub-block.js")
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewerExceptHostHeader"
}

# An ALIAS record, not CNAME. An alias costs nothing to resolve, works
# at the zone apex if the API ever moves there, and does not add a
# lookup hop.
resource "aws_route53_record" "api" {
  zone_id = var.zone_id
  name    = local.api_fqdn
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.api.domain_name
    zone_id                = aws_cloudfront_distribution.api.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "api_ipv6" {
  zone_id = var.zone_id
  name    = local.api_fqdn
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.api.domain_name
    zone_id                = aws_cloudfront_distribution.api.hosted_zone_id
    evaluate_target_health = false
  }
}

# The web client's hostname, when it has one: the same distribution as
# the API, so https://<ui host>/ui/ and https://<ui host>/v1 are one
# origin. Alias records, as for the API.
resource "aws_route53_record" "ui" {
  for_each = local.ui_fqdn == "" ? toset([]) : toset(["A", "AAAA"])

  zone_id = var.zone_id
  name    = local.ui_fqdn
  type    = each.key

  alias {
    name                   = aws_cloudfront_distribution.api.domain_name
    zone_id                = aws_cloudfront_distribution.api.hosted_zone_id
    evaluate_target_health = false
  }
}
