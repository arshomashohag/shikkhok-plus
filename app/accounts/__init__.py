"""Signup and the acceptance decisions.

Beside ``app.auth`` rather than inside it, because the two answer
different questions [security-design § 2]. ``app.auth`` proves that
someone holds a number and must never reveal whether that number is
known; this package *creates* the identity behind a number and records
what its person decides about the seats a teacher gave it.

Both belong to the identity-and-access component [components.md].
"""
