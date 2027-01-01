// The heavy part of os/model.mjs, for processors: what every place on the screen hears, and how it scores its seven ways.
// os/places.mjs holds it ready made. Make it again:  node train/make-places.mjs   (needs clang with wasm-ld)
#include <wasm_simd128.h>
#define V(p) wasm_v128_load(p)
__attribute__((export_name("places"))) void places(int cells, int L, int P, const float *all, const float *around, const float *where, const float *tell, const float *out, const float *bias, float *n, float *s) {
  const v128_t zero = wasm_f32x4_splat(0);
  for (int c = 0; c < cells; c++, around += L, where += P, n += L, s += 8) {
    v128_t s0 = V(bias), s1 = V(bias + 4);
    for (int j = 0; j < L; j += 16) {
      v128_t a[4];
      for (int i = 0; i < 4; i++) a[i] = wasm_f32x4_add(V(all + j + 4 * i), V(around + j + 4 * i));
      for (int p = 0; p < P; p++) {
        const float *t = tell + p * L + j; const v128_t x = wasm_v128_load32_splat(where + p);
        for (int i = 0; i < 4; i++) a[i] = wasm_f32x4_add(a[i], wasm_f32x4_mul(x, V(t + 4 * i)));
      }
      for (int i = 0; i < 4; i++) wasm_v128_store(n + j + 4 * i, a[i] = wasm_f32x4_pmax(zero, a[i]));
      for (int i = 0; i < 16; i++) {
        const v128_t x = wasm_v128_load32_splat(n + j + i); const float *o = out + (j + i) * 8;
        s0 = wasm_f32x4_add(s0, wasm_f32x4_mul(x, V(o))); s1 = wasm_f32x4_add(s1, wasm_f32x4_mul(x, V(o + 4)));
      }
    }
    wasm_v128_store(s, s0); wasm_v128_store(s + 4, s1);
  }
}
