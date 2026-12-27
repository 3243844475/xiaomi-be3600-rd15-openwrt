# RD15 recovery partitions — device K5UJ47696

This directory contains the explicitly requested original APPSBL (U-Boot) and
ART backups for **one specific Xiaomi BE3600 2.5G RD15**.

> WARNING: ART is device-specific. It contains RF calibration, MAC identity and
> other factory data. Writing another device's ART can break Wi-Fi and invalidate
> regulatory calibration. Do not distribute these files as a universal image or
> write them to a different RD15.

## Source device and backup format

- Model: Xiaomi BE3600 2.5G, RD15.
- Backup label: `rd15-K5UJ47696-stock-1.0.87`.
- Original NAND: GigaDevice/ESMT GD5F1GM7REYIG, 128 MiB, 2 KiB pages,
  128 KiB erase blocks, host/QPIC 8-bit ECC per 512 bytes.
- Origin: `nanddump --bb=padbad --omitoob` on stock firmware 1.0.87.
- These are ECC-corrected **main-area logical dumps without OOB/parity**.
  They are not ready-made raw programmer images. Programmer writes must use
  the programmer's ECC-aware layout or a complete validated programmer image.

## Files and original 128 MiB MTD offsets

| File | Original partition | Offset | Size | Purpose |
| --- | --- | ---: | ---: | --- |
| `mtd14-appsbl.bin` | `0:appsbl` | `0x00b80000` | 1 MiB | Original Xiaomi/Qualcomm U-Boot |
| `mtd15-appsbl_1.bin` | `0:appsbl_1` | `0x00c80000` | 1 MiB | Redundant original U-Boot |
| `mtd17-art.bin` | `0:art` | `0x00e00000` | 2 MiB | Device-specific RF calibration/MAC data |

`mtd14-appsbl.bin` and `mtd15-appsbl_1.bin` are byte-identical original
APPSBL copies. Verify them with `SHA256SUMS`.

## Important cautions

- Never write this ART to another router. Keep a second offline copy of the
  ART from the exact device being repaired.
- `APPSBLENV` is intentionally not published: it contains the device's serial
  number and `rand_key`/`rand_nonce` secret material. Keep the original
  `mtd13` backup private and never obtain it from another device.
- The custom/experimental RD15 U-Boot compiled during development never
  reached a stable boot and is intentionally not published here. Project
  records mark it **do not use**. These files are the original vendor
  APPSBL backups instead.
- Before any NAND write, verify that the backup is readable, make a fresh
  programmer dump, and confirm the target chip, OOB/ECC layout and write
  offset. A wrong offset or mismatched ART can make the unit unbootable.
- The MIBIB and other early boot partitions are not in this directory.
  They must match the target hardware layout and are not interchangeable.

## Verify

```sh
sha256sum -c recovery/rd15-K5UJ47696/SHA256SUMS
```
