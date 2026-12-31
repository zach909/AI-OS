"""Uses AI-OS on a pretend PC the way a person does: starts the disk pc/build.sh made, presses keys, moves the mouse, reads the screen.
   Needs qemu-system-x86, ovmf and mtools.   python3 pc/try.py [folder of build.sh] [bios | uefi]   (uefi has Secure Boot on)
   LOG=1 writes down what Linux says, in try-*.log.
   USB=1 starts it from a stick instead of a disk, which is much slower to pretend."""
import json, os, re, shutil, signal, socket, subprocess, sys, time

here = os.path.dirname(os.path.abspath(__file__))
work, way = (sys.argv[1:] + [None, None])[:2]
work, way = work or f'{here}/out', way or 'uefi'
disk, log, sock, shot = (f'{work}/try-{way}.{x}' for x in ('img', 'log', 'sock', 'ppm'))
raw = open(f'{work}/root/ai-os/pc/font.bin', 'rb').read(); nl = raw.index(b'\n'); font = json.loads(raw[:nl])
TIME = float(os.environ.get('SLOW', 1))                               # a pretend PC writes about five letters a second; SLOW=2 waits twice as long

shutil.copyfile(f'{work}/ai-os.img', disk)
cfg = open(f'{work}/grub.cfg').read().replace('quiet loglevel=3', 'console=ttyS0 console=tty0 loglevel=7 aios.pretend' if os.environ.get('LOG') else 'quiet loglevel=3 aios.pretend')
subprocess.run(['mcopy', '-o', '-i', f'{disk}@@1M', '-', '::/EFI/ubuntu/grub.cfg'], input=cfg.encode(), check=True)

class PC:
    def __init__(self):
        if os.path.exists(sock): os.remove(sock)
        first = []
        if way == 'uefi':
            shutil.copyfile('/usr/share/OVMF/OVMF_VARS_4M.ms.fd', f'{work}/vars.fd')
            first = ['-global', 'driver=cfi.pflash01,property=secure,value=on', '-drive', 'if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.ms.fd', '-drive', f'if=pflash,format=raw,file={work}/vars.fd']
        self.p = subprocess.Popen(['qemu-system-x86_64', '-machine', 'q35,smm=on', '-cpu', 'max', '-accel', 'kvm', '-accel', 'tcg,thread=multi', '-smp', '3', '-m', '2048', *first,
            '-device', 'qemu-xhci', '-drive', f'if=none,id=stick,format=raw,file={disk}', '-device', ('usb-storage' if os.environ.get('USB') else 'ide-hd') + ',drive=stick,bootindex=0', '-device', 'usb-kbd', '-device', 'usb-tablet',
            '-nic', 'none', '-display', 'none', '-serial', f'file:{log}', '-monitor', f'unix:{sock},server,nowait', '-qmp', f'unix:{sock}.qmp,server,nowait'], stderr=subprocess.DEVNULL)
        for _ in range(100):
            try: self.s = socket.socket(socket.AF_UNIX); self.s.connect(sock); break
            except OSError: time.sleep(0.1)
        self.tell('')
    def tell(self, line):
        if line: self.s.sendall(line.encode() + b'\n')
        got = b''
        while not got.endswith(b'(qemu) '): got += self.s.recv(65536)
        return got.decode(errors='replace')
    def picture(self):
        self.tell(f'screendump {shot}')
        with open(shot, 'rb') as f: data = f.read()
        head = re.match(rb'P6\s+(\d+)\s+(\d+)\s+255\s', data)
        self.w, self.h = int(head[1]), int(head[2]); return data[head.end():]
    def rows(self):
        """The screen, read off its dots."""
        green = self.picture()[1::3]; w = [x for x in font['widths'] if x * 80 <= self.w and x * 60 <= self.h][-1]; h = 2 * w
        at = nl + 1 + sum(x * x * 2 * len(font['chars']) for x in font['widths'] if x < w)
        shade = bytes(int(18 + 212 * v / 255 + 0.5) for v in range(256))      # the green of glass.mjs
        shapes = {raw[at + i * w * h: at + (i + 1) * w * h].translate(shade): c for i, c in enumerate(font['chars'])}
        left, top = (self.w - 80 * w) // 2, (self.h - 30 * h) // 2; self.cell, self.left, self.top = w, left, top; out = []
        for y in range(23):
            row = ''
            for x in range(80):
                first = (top + y * h) * self.w + left + x * w
                row += shapes.get(b''.join(green[first + j * self.w: first + j * self.w + w] for j in range(h)), '?')
            out.append(row.rstrip())
        return out
    def wait(self, what, seconds=240):
        end, rows = time.time() + seconds * TIME, []
        while time.time() < end:
            if self.p.poll() is not None or 'Kernel panic' in open(log, errors='replace').read(): break
            try: rows = self.rows()
            except (OSError, TypeError, IndexError): rows = []
            if re.search(what, '\n'.join(rows)): return '\n'.join(rows)
            time.sleep(1)
        raise SystemExit(f'never saw {what!r}; the screen was\n' + '\n'.join(rows))
    def still(self):
        """The screen once the AI has finished drawing it."""
        was, since = None, time.time()
        while time.time() - since < 6 * TIME:
            rows = self.rows()
            if rows != was: was, since = rows, time.time()
            time.sleep(1)
        return '\n'.join(was)
    def page(self, n):
        """From home to the n-th file."""
        self.type('my files'); self.press('ret'); self.wait('^Files'); self.press(*['down'] * n, 'ret'); self.wait('^Notes'); return self.still()
    def home(self): self.press('ctrl-q'); self.wait('Say what you want')
    NAMES = {' ': 'spc', '\n': 'ret', ',': 'comma', '.': 'dot', '-': 'minus', '!': 'shift-1', ':': 'shift-semicolon', "'": 'apostrophe'}
    def press(self, *keys):
        for k in keys: self.tell(f'sendkey {k} 30'); time.sleep(0.12)
    def type(self, text): self.press(*[self.NAMES.get(c, f'shift-{c.lower()}' if c.isupper() else c) for c in text])
    def click(self, x, y):
        """With the pretend touch screen, which knows places on the screen."""
        self.ask({'type': 'abs', 'data': {'axis': 'x', 'value': int(x / self.w * 32767)}}, {'type': 'abs', 'data': {'axis': 'y', 'value': int(y / self.h * 32767)}}); time.sleep(0.3)
        for down in (True, False): self.ask({'type': 'btn', 'data': {'button': 'left', 'down': down}}); time.sleep(0.2)
    def slide(self, x, y):
        """With the pretend mouse, which only knows how far it moved: like a person, by looking where the arrow is."""
        self.tell('mouse_move 1 1')
        for _ in range(12):
            time.sleep(1)
            dots = self.picture(); at = next(i for i in range(0, len(dots), 3) if dots[i:i + 3] == b'\0\0\0') // 3
            dx, dy = int(x) - at % self.w, int(y) - at // self.w
            if abs(dx) < 4 and abs(dy) < 4: break
            self.tell(f'mouse_move {max(-200, min(200, dx))} {max(-200, min(200, dy))}')
        self.tell('mouse_button 1'); time.sleep(0.2); self.tell('mouse_button 0')
    def ask(self, *events):
        q = socket.socket(socket.AF_UNIX); q.connect(sock + '.qmp'); f = q.makefile('rw')
        for line in ({'execute': 'qmp_capabilities'}, {'execute': 'input-send-event', 'arguments': {'events': list(events)}}):
            f.readline() if 'arguments' not in line else None
            f.write(json.dumps(line) + '\n'); f.flush(); got = json.loads(f.readline()); assert 'return' in got, got
        q.close()
    def save(self, name):
        from PIL import Image
        self.picture(); Image.open(shot).save(f'{work}/{way}-{name}.png')
    def off(self, seconds=120):
        self.p.wait(seconds * TIME)

def step(text): print(f'{time.time() - began:5.0f}s  {text}', flush=True)
signal.signal(signal.SIGTERM, lambda *_: sys.exit('stopped'))
began = time.time(); pc = PC()
try:
    pc.wait('Say what you want'); step(f'it started into the home screen, {pc.w} by {pc.h}'); pc.save('home')
    pc.type('write a note'); pc.press('ret'); pc.wait('^Notes')
    pc.type('Hello from a real PC!\nIt has no browser.'); pc.wait('It has no browser.'); pc.press('ctrl-s'); pc.wait('Kept'); step('a note was written and kept')
    if os.environ.get('SHORT') is None:
        pc.home(); pc.type('show my files'); pc.wait('files▌'); pc.click(pc.left + 1.5 * pc.cell, pc.top + 48 * pc.cell); pc.wait('^Files[\\s\\S]*Hello from a real PC!'); step('the button Go worked by touch')
        pc.save('files'); pc.slide(pc.left + 11 * pc.cell, pc.top + 48.5 * pc.cell); page = pc.wait('Do:▌'); step('the button Open worked with the mouse'); print(page); pc.save('computer'); step('the computer is in the AI')
        assert re.search(r'RAM: \d+ of \d+ MB', page) and re.search('CPU: 3 cores', page) and 'Wifi: on\nCamera: yes' in re.sub('\n +', '\n', page)
        pc.home(); page = pc.page(1); print(page); assert re.search(r'Wifi is on\n\n  Pretend Cafe, \d+%▌', page); step('the wifi around is in the AI')
        pc.home(); page = pc.page(2); print(page); pc.save('camera'); assert re.search(r'(\n  [icoem]{48}){18}▌', page) and 'not what' not in page; step('the AI drew what the camera saw')
        pc.home(); pc.page(0); pc.type(' wifi off'); pc.wait('wifi off▌'); pc.press('ctrl-s'); pc.wait('Kept')
        pc.home(); assert 'Wifi: off▌' in pc.page(1); step('wifi went off when asked')
        pc.home(); pc.page(0); pc.type(' wifi on'); pc.wait('wifi on▌'); pc.press('ctrl-s'); pc.wait('Kept')
        pc.home(); assert 'Wifi is on' in pc.page(1); step('and on again')
        pc.home()
    else: pc.home()
    pc.type('new note'); pc.press('ret'); pc.wait('^Notes'); pc.type('Not kept by hand'); pc.wait('by hand')
    pc.tell('system_powerdown'); pc.off(); step('the power button turned it off')
    pc = PC(); pc.wait('Say what you want'); pc.type('my files'); pc.press('ret'); pc.wait('Hello from a real PC!'); pc.wait('Not kept by hand'); step('both notes were there after starting again')
    pc.press('ret'); pc.wait('Do:▌'); pc.type(' turn off'); pc.wait('turn off▌'); pc.press('ctrl-s'); pc.off(); step('the AI turned the computer off when asked')
finally:
    if pc.p.poll() is None: pc.p.kill()
print('all good')
