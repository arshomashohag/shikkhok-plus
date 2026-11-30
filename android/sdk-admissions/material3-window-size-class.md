# SDK admission: Compose Material 3 window size classes

- **Artifacts**: `androidx.compose.material3:material3-window-size-class:1.3.1`
  (and its Android variant `material3-window-size-class-android:1.3.1`),
  versioned by the Compose BOM 2024.10.01 together with `material3`. Its one
  new transitive dependency is `androidx.window:window:1.0.0` (runtime only).
  Everything else it needs (Compose runtime, ui, ui-unit, ui-util) was already
  on the classpath.
- **What it is**: AndroidX, published by Google, licensed Apache-2.0. The
  conventional way to tell a phone from a tablet in Compose: Material's
  window size classes (compact under 600dp, medium, expanded).
- **Why it is needed**: the v2 redesign's adaptive shell. At 600dp and wider
  the bottom bar becomes an 88dp navigation rail, and at 1200dp a labelled
  rail (DS-Foundations, "Responsive model"). The app calls
  `WindowSizeClass.calculateFromSize` with the space the shell actually has,
  in `core/designsystem/AdaptiveNav.kt`. Hand-rolled breakpoints on
  `LocalConfiguration` would work, but the project practice is conventional,
  documented Google choices over clever ones [OC-3, D-27].
- **Network**: none. It reads the window's size on the device and transmits
  nothing.
- **Identifiers**: sends and reads no device or advertising identifier.
- **Analytics and crash reporting**: none.
- **Forbidden-identifier check**: done against the project set (AAID, SIM
  serial, build serial, BSSID, MAC, SSID, IMEI, IMSI, AD_ID,
  TelephonyManager, SMS read, location). The class files of both new jars
  (`material3-window-size-class` 9 classes, `androidx.window` 103 classes)
  were scanned for `getImei`, `getSubscriberId`, `getSimSerialNumber`,
  `getLine1Number`, `getSerial`, `getMacAddress`, `getBSSID`, `getSSID`,
  `AdvertisingIdClient`, `android_id`, `TelephonyManager` and `SmsManager`:
  none is referenced. The release build's DEX scan (`verifyReleaseDex`)
  remains the gate.

## Permissions merged into the manifest

None. `material3-window-size-class` declares no permission.
`androidx.window` declares none either; it adds two optional
`<uses-library>` entries (`androidx.window.extensions`,
`androidx.window.sidecar`, both `required="false"`), which are the
platform's window-extension libraries for foldables and grant nothing.
`verifyReleasePermissions` confirms the merged manifest.
