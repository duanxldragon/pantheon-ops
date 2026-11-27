# T05 V5 live credential acceptance

- Run: omx_accept_20261121_t05v5_20261127051225_45311
- Target: 115.190.251.143
- Status: PASS

- [x] v5-00 admin login and trusted host identity (11015ms)
- [x] v5-01 reuse authorized host and create marker package (59ms)
- [x] v5-02 create scoped real credential A (secret redacted) (27ms)
- [x] v5-03 start via credential A reaches real SSH success and remote marker (10253ms)
- [x] v5-04 in-use credential delete refused; A rotation bumps version (34ms)
- [x] v5-05 credential B fake fails, rotated to real then succeeds (25788ms)
- [x] v5-06 deactivate A refuses new start (113ms)
- [x] v5-07 cleanup owned fixtures (356ms)
