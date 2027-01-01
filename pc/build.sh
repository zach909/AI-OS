#!/bin/bash
# Makes ai-os.img: a disk that starts a PC straight into AI-OS. For Ubuntu 24.04 on x86-64; it needs no root, except to install:
#   apt install gcc busybox-static iw e2fsprogs mtools dosfstools gdisk zstd kmod cpio grub-common python3-pil fonts-dejavu-core
# and node 22. Usage: pc/build.sh [folder to work in]
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); work=$(mkdir -p "${1:-$here/pc/out}" && cd "${1:-$here/pc/out}" && pwd)
kernel=$(apt-cache depends linux-image-generic-hwe-24.04 | sed -n 's/.*linux-image-\([0-9].*-generic\)$/\1/p' | head -1)
export PATH=$PATH:/sbin:/usr/sbin

# ── the parts that come from Ubuntu, as they are and signed, so that Secure Boot accepts them ──
mkdir -p "$work/debs"; cd "$work/debs"
for p in linux-image-$kernel linux-modules-$kernel shim-signed grub-efi-amd64-signed grub-pc-bin wireless-regdb \
         linux-firmware-{intel,broadcom,marvell,qualcomm}-wireless linux-firmware-{realtek,mediatek}; do
  ls "${p}"_*.deb >/dev/null 2>&1 || apt-get download -qq "$p" 2>/dev/null
done
if [ "$(cat ../ubuntu/done 2>/dev/null)" != "$kernel" ]; then rm -rf ../ubuntu; mkdir ../ubuntu; for d in *.deb; do dpkg-deb -x "$d" ../ubuntu; done; echo "$kernel" > ../ubuntu/done; fi
ubuntu=$work/ubuntu; [ -e "$ubuntu/usr/lib/firmware" ] && firmware=$ubuntu/usr/lib/firmware || firmware=$ubuntu/lib/firmware

# ── the system: AI-OS, node, and a handful of small programs ──
root=$work/root; rm -rf "$root"; mkdir -p "$root"/{bin,proc,sys,dev,run,tmp,files,ai-os/pc,etc,lib/modules}
cp /bin/busybox "$root/bin/"; for a in $(busybox --list | grep -vx busybox); do ln -sf busybox "$root/bin/$a"; done
rm -f "$root/bin/modprobe"
gcc -O2 -Wall -static "$here/pc/hands.c" -o "$root/bin/hands"
for p in "$(command -v node)" "$(command -v iw)" "$(command -v e2fsck)" "$(readlink -f "$(command -v modprobe)")"; do
  cp -L "$p" "$root/bin/"
  for l in $(ldd "$p" | grep -o '/[^ ]*'); do mkdir -p "$root$(dirname "$l")"; cp -L "$l" "$root$l"; done
done
ln -sf kmod "$root/bin/modprobe"; strip "$root/bin/node"
cp -r "$here/os" "$here/ais" "$here/package.json" "$root/ai-os/"; cp "$here"/pc/*.mjs "$root/ai-os/pc/"
chars=$(node -e 'const b=require("fs").readFileSync(process.argv[1]),h=JSON.parse(b.subarray(0,b.indexOf(10)));process.stdout.write([...new Set([...h.chars,...h.buttons.flatMap(([l])=>[...l])])].join(""))' "$here/ais/ai-os.model")
python3 "$here/pc/font.py" "$root/ai-os/pc/font.bin" "$chars"
install -m 755 "$here/pc/init" "$root/init"

# ── drivers: keys, mice, touch, USB, disks, wifi and cameras, and what those need ──
cd "$ubuntu/lib/modules/$kernel"
grep -E '^kernel/drivers/(hid|input|i2c|mfd|usb/(storage|host|common|core|dwc3|typec)|ata|mmc|net/wireless|media/(usb/uvc|test-drivers/vivid))/' modules.order | sed 's/\.ko.*//' > "$work/wanted"
sed -i -E '/hid-sensor|\/hid\/(amd-sfh|intel-ish|intel-thc)|\/net\/wireless\/(ath\/(ath12k|wil6210|wcn36xx)|quantenna|st|silabs|ti)/d' "$work/wanted"
cp modules.order modules.builtin modules.builtin.modinfo "$work/"
all=$work/all; if [ "$(cat "$all/done" 2>/dev/null)" != "$kernel" ]; then rm -rf "$all"; mkdir -p "$all/lib/modules"; cp -r . "$all/lib/modules/$kernel"; depmod -b "$all" "$kernel"; echo "$kernel" > "$all/done"; fi
to=$root/lib/modules/$kernel; mkdir -p "$to"
awk -F: 'NR==FNR { want[$1]=1; next } { k=$1; sub(/\.ko.*/, "", k); if (k in want) print $1, $2 }' "$work/wanted" "$all/lib/modules/$kernel/modules.dep" | tr ' ' '\n' | sed '/^$/d' | sort -u > "$work/taken"
while read -r m; do mkdir -p "$to/$(dirname "$m")"; zstd -dqf "$m" -o "$to/${m%.zst}"; done < "$work/taken"
cp "$work"/modules.{order,builtin,builtin.modinfo} "$to/"; depmod -b "$root" "$kernel"

# The programs that wifi cards need inside them. A driver names every version it can use: for Intel the newest that exists is enough.
mkdir -p "$root/lib/firmware"
have() { ls "$firmware/$1" "$firmware/$1.zst" "$firmware/$1.xz" 2>/dev/null | head -1 || true; }
take() { local f; f=$(have "$1"); [ -n "$f" ] || return 0; mkdir -p "$root/lib/firmware/$(dirname "$1")"; case $f in *.zst) zstd -dqf "$f" -o "$root/lib/firmware/$1";; *.xz) xz -dc "$f" > "$root/lib/firmware/$1";; *) cp -L "$f" "$root/lib/firmware/$1";; esac; }
find "$to/kernel/drivers/net/wireless" "$to/kernel/drivers/media" -name '*.ko' -exec modinfo -F firmware {} + | sort -u | while read -r f; do
  if [[ $f =~ ^(.*iwlwifi-.*-)([0-9]+)\.ucode$ ]]; then
    for ((v = BASH_REMATCH[2]; v > 0; v--)); do [ -n "$(have "${BASH_REMATCH[1]}$v.ucode")" ] && { take "${BASH_REMATCH[1]}$v.ucode"; break; }; done
  elif [[ $f != *'*'* ]]; then take "$f"; fi
done
take regulatory.db; take regulatory.db.p7s
( cd "$root" && find . | LC_ALL=C sort | cpio -o -H newc -R 0:0 --quiet | zstd -T0 -12 -q ) > "$work/initrd"
cp "$ubuntu/boot/vmlinuz-$kernel" "$work/vmlinuz"

# ── the disk: 1 for old PCs' starter, 2 what starts, 3 the person's files ──
cd "$work"
cat > grub.cfg <<'G'
set timeout=0
insmod all_video
search --no-floppy --set=root --file /ai-os/vmlinuz
set gfxmode=auto
set gfxpayload=keep
if [ "$grub_platform" = pc ]; then set gfxpayload=auto,1024x768x32,800x600x32; fi
linux /ai-os/vmlinuz quiet loglevel=3 vt.global_cursor_default=0 fbcon=nodefer panic=10
initrd /ai-os/initrd
boot
G
M=$(( ($(stat -c %s initrd) + $(stat -c %s vmlinuz)) / 1048576 + 24 )); FILES=128
[ $M -ge 272 ] || M=272                                               # room for pieces of 4 KB: with smaller ones a PC takes minutes to read this
rm -f esp files.img ai-os.img; truncate -s ${M}M esp; mkfs.vfat -F 32 -s 8 -n AI-OS esp >/dev/null
mmd -i esp ::/EFI ::/EFI/BOOT ::/EFI/ubuntu ::/ai-os
mcopy -i esp "$ubuntu/usr/lib/shim/shimx64.efi.signed.latest" ::/EFI/BOOT/BOOTX64.EFI
mcopy -i esp "$ubuntu/usr/lib/shim/mmx64.efi" ::/EFI/BOOT/mmx64.efi
mcopy -i esp "$ubuntu/usr/lib/grub/x86_64-efi-signed/grubx64.efi.signed" ::/EFI/BOOT/grubx64.efi
mcopy -i esp grub.cfg ::/EFI/ubuntu/grub.cfg; mcopy -i esp vmlinuz initrd ::/ai-os/
truncate -s ${FILES}M files.img; mkfs.ext4 -q -L AIOS-FILES -E root_owner=0:0 files.img
truncate -s $((M + FILES + 3))M ai-os.img
sgdisk -a 1 -n 1:34:2047 -t 1:ef02 -n 2:2048:+${M}M -t 2:ef00 -c 2:AI-OS -n 3:$((2048 + M * 2048)):+${FILES}M -t 3:8300 -c 3:AIOS-FILES ai-os.img >/dev/null
dd if=esp of=ai-os.img bs=1M seek=1 conv=notrunc status=none; dd if=files.img of=ai-os.img bs=1M seek=$((M + 1)) conv=notrunc status=none
# Old PCs (and virtual machines set up as one) read the first sector, which reads sector 34 on, which is grub.
bios=$ubuntu/usr/lib/grub/i386-pc
grub-mkimage -d "$bios" -O i386-pc -p '(hd0,gpt2)/EFI/ubuntu' -o core.img biosdisk part_gpt fat normal configfile search search_fs_file linux all_video vbe vga gfxterm boot echo test
python3 - "$bios/boot.img" core.img ai-os.img <<'P'
import struct, sys
boot, core = (bytearray(open(f, 'rb').read()) for f in sys.argv[1:3])
assert len(core) <= (2048 - 34) * 512
boot[0x5c:0x64] = struct.pack('<Q', 34); boot[0x66:0x68] = b'\x90\x90'      # where the rest is; and trust the disk the PC started from
core[0x1f4:0x1fc] = struct.pack('<Q', 35)
with open(sys.argv[3], 'r+b') as f:
    f.write(boot[:440]); f.seek(510); f.write(b'\x55\xaa'); f.seek(34 * 512); f.write(core)
P
sgdisk -v ai-os.img | tail -3
rm -f esp files.img; ls -lh "$work"/{vmlinuz,initrd,ai-os.img}
