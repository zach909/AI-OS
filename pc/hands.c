/*
 * What only C can ask of Linux. It decides nothing: it turns hardware into plain lines or bytes for main.mjs and machine.mjs.
 *
 *   hands          first "screen WIDTH HEIGHT STRIDE BITS RED GREEN BLUE", then a line for everything the person does:
 *                    key CODE VALUE     1 down, 2 held, 0 up (Linux key codes)
 *                    move X Y           mouse or touchpad, in dots
 *                    at X Y             pen, touch screen or a virtual machine's mouse, 0 to 65535 across the screen
 *                    button VALUE       1 down, 0 up
 *   hands camera   one picture as "WIDTH HEIGHT\n" and a byte of grey for every dot
 */
#include <errno.h>
#include <fcntl.h>
#include <linux/fb.h>
#include <linux/input.h>
#include <linux/kd.h>
#include <linux/videodev2.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#define MOST 32
#define HAS(bits, n) ((bits[(n) / 8] >> ((n) % 8)) & 1)
enum { MOUSE, DIRECT, PAD };
struct device { int fd, kind, down, fresh, x, y, fromx, fromy, moved, minx, maxx, miny, maxy; long since; } devices[MOST];

static long now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000 + t.tv_nsec / 1000000; }

/* Open what was plugged in since the last look. */
static void look(void) {
  for (int i = 0; i < MOST; i++) {
    struct device *d = &devices[i];
    char path[32];
    snprintf(path, sizeof path, "/dev/input/event%d", i);
    if (d->fd >= 0 || (d->fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC)) < 0) continue;
    unsigned char abs[ABS_CNT / 8 + 1] = {0}, prop[INPUT_PROP_CNT / 8 + 1] = {0};
    struct input_absinfo x = {0}, y = {0};
    ioctl(d->fd, EVIOCGBIT(EV_ABS, sizeof abs), abs);
    ioctl(d->fd, EVIOCGPROP(sizeof prop), prop);
    d->kind = MOUSE; d->down = 0;
    if (HAS(abs, ABS_X) && HAS(abs, ABS_Y) && !ioctl(d->fd, EVIOCGABS(ABS_X), &x) && !ioctl(d->fd, EVIOCGABS(ABS_Y), &y) && x.maximum > x.minimum && y.maximum > y.minimum) {
      d->kind = HAS(prop, INPUT_PROP_POINTER) ? PAD : DIRECT;
      d->minx = x.minimum; d->maxx = x.maximum; d->miny = y.minimum; d->maxy = y.maximum; d->x = x.value; d->y = y.value;
    }
  }
}

static void event(struct device *d, struct input_event *e) {
  static int dx, dy;
  if (e->type == EV_KEY) {
    if (e->code == BTN_LEFT) printf("button %d\n", e->value);
    else if (e->code == BTN_TOUCH) {
      d->down = e->value;
      if (d->kind == DIRECT) d->fresh = 1;                            /* said after its place is known */
      else if (e->value) { d->fresh = 1; d->moved = 0; d->since = now(); }
      else if (d->kind == PAD && now() - d->since < 200 && d->moved < (d->maxx - d->minx) / 40) printf("button 1\nbutton 0\n");
    } else if (e->code < BTN_MISC) printf("key %d %d\n", e->code, e->value);
  } else if (e->type == EV_REL) {
    if (e->code == REL_X) dx += e->value;
    if (e->code == REL_Y) dy += e->value;
  } else if (e->type == EV_ABS && d->kind != MOUSE) {
    if (e->code == ABS_X) d->x = e->value;
    if (e->code == ABS_Y) d->y = e->value;
  } else if (e->type == EV_SYN && e->code == SYN_REPORT) {
    if (d->kind == DIRECT && (d->x != d->fromx || d->y != d->fromy || d->fresh)) {
      printf("at %ld %ld\n", (d->x - d->minx) * 65535L / (d->maxx - d->minx), (d->y - d->miny) * 65535L / (d->maxy - d->miny));
      if (d->fresh) printf("button %d\n", d->down);
      d->fromx = d->x; d->fromy = d->y;
    }
    if (d->kind == PAD && d->down) {
      if (!d->fresh) { int mx = d->x - d->fromx, my = d->y - d->fromy; d->moved += abs(mx) + abs(my); dx += mx * 1200 / (d->maxx - d->minx); dy += my * 1200 / (d->maxx - d->minx); }
      d->fromx = d->x; d->fromy = d->y;
    }
    d->fresh = 0;
    if (dx || dy) printf("move %d %d\n", dx, dy);
    dx = dy = 0;
  }
}

static int hands(void) {
  /* The screen belongs to the AI: Linux writes no text on it, and does not act on the keys itself. */
  int tty = open("/dev/tty0", O_RDWR | O_CLOEXEC), fb = open("/dev/fb0", O_RDWR | O_CLOEXEC);
  if (tty >= 0) { ioctl(tty, KDSETMODE, KD_GRAPHICS); ioctl(tty, KDSKBMODE, K_OFF); }
  struct fb_var_screeninfo v; struct fb_fix_screeninfo f;
  if (fb < 0 || ioctl(fb, FBIOGET_VSCREENINFO, &v) || ioctl(fb, FBIOGET_FSCREENINFO, &f)) { fprintf(stderr, "no screen\n"); return 1; }
  /* Linux leaves the screen of the starting steps up until somebody asks for the screen. */
  v.activate = FB_ACTIVATE_NOW | FB_ACTIVATE_FORCE;
  ioctl(fb, FBIOPUT_VSCREENINFO, &v); ioctl(fb, FBIOBLANK, FB_BLANK_UNBLANK);
  printf("screen %u %u %u %u %u %u %u\n", v.xres, v.yres, f.line_length, v.bits_per_pixel, v.red.offset, v.green.offset, v.blue.offset);
  for (int i = 0; i < MOST; i++) devices[i].fd = -1;
  for (;;) {
    struct pollfd p[MOST + 1];
    look(); fflush(stdout);
    for (int i = 0; i < MOST; i++) p[i] = (struct pollfd){ devices[i].fd, POLLIN, 0 };
    p[MOST] = (struct pollfd){ 0, POLLIN, 0 };                          /* main.mjs holds the other end: when it stops, so does this */
    if (poll(p, MOST + 1, 1000) < 0 && errno != EINTR) return 1;
    if (p[MOST].revents & (POLLHUP | POLLERR)) return 0;
    for (int i = 0; i < MOST; i++) if (devices[i].fd >= 0 && p[i].revents) {
      struct input_event e[64];
      ssize_t n;
      while ((n = read(devices[i].fd, e, sizeof e)) > 0) for (int j = 0; j < (int)(n / sizeof *e); j++) event(&devices[i], &e[j]);
      if (n == 0 || (n < 0 && errno != EAGAIN)) { close(devices[i].fd); devices[i].fd = -1; }    /* pulled out */
    }
  }
}

/* The first camera that gives plain pictures. Its first pictures are thrown away: a camera needs a moment to get used to the light. */
static int camera(void) {
  for (int i = 0; i < 16; i++) {
    char path[24];
    snprintf(path, sizeof path, "/dev/video%d", i);
    int fd = open(path, O_RDWR | O_NONBLOCK);
    struct v4l2_capability can;
    if (fd < 0) continue;
    struct v4l2_format f = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE };
    f.fmt.pix.width = 640; f.fmt.pix.height = 480; f.fmt.pix.pixelformat = V4L2_PIX_FMT_YUYV; f.fmt.pix.field = V4L2_FIELD_NONE;
    struct v4l2_requestbuffers ask = { .count = 4, .type = V4L2_BUF_TYPE_VIDEO_CAPTURE, .memory = V4L2_MEMORY_MMAP };
    if (ioctl(fd, VIDIOC_QUERYCAP, &can) || !(can.device_caps & V4L2_CAP_VIDEO_CAPTURE) || ioctl(fd, VIDIOC_S_FMT, &f) || f.fmt.pix.pixelformat != V4L2_PIX_FMT_YUYV || ioctl(fd, VIDIOC_REQBUFS, &ask) || ask.count > 32) { close(fd); continue; }
    unsigned char *at[32]; size_t size[32]; int good = 1;
    for (unsigned b = 0; b < ask.count; b++) {
      struct v4l2_buffer q = { .index = b, .type = ask.type, .memory = ask.memory };
      if (ioctl(fd, VIDIOC_QUERYBUF, &q) || (at[b] = mmap(0, size[b] = q.length, PROT_READ, MAP_SHARED, fd, q.m.offset)) == MAP_FAILED || ioctl(fd, VIDIOC_QBUF, &q)) { good = 0; break; }
    }
    int type = ask.type;
    if (!good || ioctl(fd, VIDIOC_STREAMON, &type)) { close(fd); continue; }
    for (int shot = 0;; shot++) {
      struct pollfd p = { fd, POLLIN, 0 };
      struct v4l2_buffer q = { .type = ask.type, .memory = ask.memory };
      if (poll(&p, 1, 3000) <= 0 || ioctl(fd, VIDIOC_DQBUF, &q)) break;
      unsigned w = f.fmt.pix.width, h = f.fmt.pix.height, line = f.fmt.pix.bytesperline;
      if (shot >= 12 && !(q.flags & V4L2_BUF_FLAG_ERROR) && q.bytesused >= (size_t)line * h && size[q.index] >= (size_t)line * h) {
        printf("%u %u\n", w, h);
        for (unsigned y = 0; y < h; y++) for (unsigned x = 0; x < w; x++) putchar(at[q.index][y * line + x * 2]);
        ioctl(fd, VIDIOC_STREAMOFF, &type);
        return fflush(stdout) ? 1 : 0;
      }
      if (shot > 60 || ioctl(fd, VIDIOC_QBUF, &q)) break;
    }
    close(fd);
  }
  fprintf(stderr, "no camera\n");
  return 1;
}

int main(int n, char **words) { return n > 1 && !strcmp(words[1], "camera") ? camera() : hands(); }
