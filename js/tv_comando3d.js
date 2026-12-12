/* Ludus · o comando em 3D do modo TV
 *
 * Não há ficheiro de modelo. O corpo nasce do contorno do comando visto de
 * frente, com as medidas de um a sério (16 × 10,6 cm), insuflado até à
 * espessura certa. Cada peça é uma função de distância (quão longe um ponto
 * está da superfície, negativo por dentro), que deixa juntar formas com
 * transições macias, como as de plástico moldado. Cada função é percorrida numa
 * grelha e transformada em triângulos; depois disso é uma malha normal, que
 * qualquer placa desenha sem esforço.
 *
 * As medidas são centímetros. `x` para a direita, `y` para os gatilhos, `z` para
 * quem olha. O centro é o meio do comando.
 *
 * Este ficheiro corre em dois sítios: na página, e num trabalhador que só faz
 * as malhas. São as mesmas contas, e assim o ecrã não pára enquanto elas duram.
 *
 *   LudusComando3D.preparar()               faz as malhas já, sem desenhar nada
 *   LudusComando3D.criar(tela, familia, o)  { pronto, pad, marcar, fechar }
 *                                           o.lado   a três quartos, para montra
 *                                           o.ler    de onde vem o comando, a cada quadro
 */
(function () {
  'use strict';
  var NA_PAGINA = typeof window !== 'undefined';
  if (NA_PAGINA && window.LudusComando3D) return;

  var abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot;

  // ── Formas ──────────────────────────────────────────────────────────────

  function junta(a, b, k) { var h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; }
  function corta(a, b, k) { return -junta(-a, -b, k); }
  function caixa(x, y, z, hx, hy, hz, r) {
    var qx = abs(x) - hx + r, qy = abs(y) - hy + r, qz = abs(z) - hz + r;
    return hyp(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
  }
  function rectangulo(x, y, hx, hy, r) {
    var qx = abs(x) - hx + r, qy = abs(y) - hy + r;
    return hyp(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r;
  }
  /* Um cone de pontas redondas, entre a e b, com raios ra e rb. É a distância
   * exacta (a fórmula é de Inigo Quilez): as aproximações deixam um vinco onde o
   * cone encontra a bola da ponta. */
  function cone(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
    var vx = bx - ax, vy = by - ay, vz = bz - az, l2 = vx * vx + vy * vy + vz * vz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    var px = x - ax, py = y - ay, pz = z - az, u = px * vx + py * vy + pz * vz, w = u - l2;
    var qx = px * l2 - vx * u, qy = py * l2 - vy * u, qz = pz * l2 - vz * u, x2 = qx * qx + qy * qy + qz * qz, y2 = u * u * l2, z2 = w * w * l2;
    var k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(w) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(u) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + u * rr) * il2 - ra;
  }

  var ANALOGICO = { x: 2.74, y: -1.12 }, CRUZETA = { x: -5.42, y: 1.32 }, FACE = { x: 5.42, y: 1.32 };

  // O contorno, do meio de cima ao meio de baixo, pela direita.
  var CONTORNO = [[0, 4.06], [1.5, 4.06], [2.7, 4.0], [3.45, 3.82], [4.4, 3.74], [5.4, 3.7], [6.25, 3.42], [6.95, 2.8], [7.42, 1.9],
    [7.72, 0.7], [7.92, -0.7], [8.0, -2.1], [7.95, -3.5], [7.72, -4.8], [7.22, -5.85], [6.45, -6.3], [5.7, -6.02], [5.16, -5.2], [4.66, -4.25],
    [4.1, -3.5], [3.35, -3.06], [2.2, -2.94], [0, -2.92]];
  // A peça preta do meio: sobe pelos lados do touchpad, contorna os analógicos e
  // desce por dentro dos punhos até acabar em bico.
  var PRETO = [[0, 4.9], [3.28, 4.9], [3.2, 3.4], [3.06, 2.1], [3.02, 1.3], [3.24, 0.62], [3.78, 0.02], [4.32, -0.62], [4.74, -1.5], [4.98, -2.5],
    [5.16, -3.4], [5.34, -4.3], [5.42, -5.0], [5.36, -5.7], [5.1, -6.4], [3.6, -5.2], [2, -4], [0, -4]];

  function curva(pontos, partes) {
    var saem = [];
    for (var i = 0; i < pontos.length - 1; i++) {
      var a = pontos[i - 1] || [-pontos[1][0], pontos[1][1]], b = pontos[i], c = pontos[i + 1], d = pontos[i + 2] || [-pontos[i][0], pontos[i][1]];
      for (var p = 0; p < partes; p++) {
        var u = p / partes, u2 = u * u, u3 = u2 * u;
        saem.push([0, 1].map(function (e) {
          return 0.5 * (2 * b[e] + (c[e] - a[e]) * u + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * u2 + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * u3);
        }));
      }
    }
    saem.push(pontos[pontos.length - 1]);
    return saem;
  }

  /* A distância a um contorno fechado, guardada numa grelha de meio comando. */
  function campoDe(pontos, passo) {
    var linha = curva(pontos, 10), nx = Math.ceil(9.6 / passo) + 1, ny = Math.ceil(14 / passo) + 1, d = new Float32Array(nx * ny);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var x = i * passo, y = j * passo - 8, perto = 1e9, dentro = false;
      for (var k = 0; k < linha.length - 1; k++) {
        var ax = linha[k][0], ay = linha[k][1], bx = linha[k + 1][0], by = linha[k + 1][1];
        var vx = bx - ax, vy = by - ay, u = ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        var ex = x - ax - vx * u, ey = y - ay - vy * u, e = ex * ex + ey * ey;
        if (e < perto) perto = e;
        if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) dentro = !dentro;
      }
      d[i + nx * j] = (dentro ? -1 : 1) * Math.sqrt(perto);
    }
    return { d: d, nx: nx, ny: ny, passo: passo };
  }

  /* Insuflar: por dentro do contorno, o valor vai de 1 na borda a quase 0 no
   * meio, sem cristas (é a solução de uma membrana presa à borda). Nas partes
   * estreitas, como os punhos, sobe menos -- e por isso elas saem mais finas. */
  var LARGO = 1.28;
  function insuflar(campo) {
    var nx = campo.nx, ny = campo.ny, s = campo.d, q = new Float32Array(s.length), k = campo.passo * campo.passo / (LARGO * LARGO), borda = campo.passo * 1.3;
    for (var i = 0; i < q.length; i++) q[i] = s[i] > -borda ? 1 + s[i] / LARGO : Math.exp(s[i] / LARGO);
    for (var volta = 0; volta < 160; volta++) for (var j = 1; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var o = i + nx * j;
      if (s[o] > -borda) continue;
      var alvo = (q[o + 1] + q[i ? o - 1 : o + 1] + q[o - nx] + q[o + nx]) / (4 + k);
      q[o] += (alvo - q[o]) * 1.7;
    }
    return { d: q, nx: nx, ny: ny, passo: campo.passo };
  }

  // Interpolação por B-spline: as normais saem lisas, sem se ver a grelha.
  function ler(c, x, y) {
    var u = abs(x) / c.passo, v = (y + 8) / c.passo;
    u = min(u, c.nx - 2.01); v = min(max(v, 1), c.ny - 2.01);
    var i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), a = u - i, b = v - j, d = c.d, nx = c.nx;
    var a0 = 0.5 * (0.5 - a) * (0.5 - a), a2 = 0.5 * (0.5 + a) * (0.5 + a), a1 = 1 - a0 - a2;
    var b0 = 0.5 * (0.5 - b) * (0.5 - b), b2 = 0.5 * (0.5 + b) * (0.5 + b), b1 = 1 - b0 - b2;
    var e = i ? i - 1 : 1, m = nx * j;
    return b0 * (a0 * d[e + m - nx] + a1 * d[i + m - nx] + a2 * d[i + 1 + m - nx]) + b1 * (a0 * d[e + m] + a1 * d[i + m] + a2 * d[i + 1 + m])
      + b2 * (a0 * d[e + m + nx] + a1 * d[i + m + nx] + a2 * d[i + 1 + m + nx]);
  }

  var contorno = null, cheio = null;
  function preparar() { if (!cheio) { contorno = campoDe(CONTORNO, 0.08); cheio = insuflar(contorno); } }
  function borda(x, y) { return ler(contorno, x, y); }

  function suaveEntre(a, b, x) { x = min(max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); }
  /* O meio da espessura: os punhos dobram para trás, e o cimo também um pouco. */
  function dobra(x, y) {
    var p = max(0, -y - 0.6), c = max(0, y - 1.4);
    return -0.05 - 0.042 * p * p * suaveEntre(3, 5.6, abs(x)) - 0.022 * c * c;
  }
  function corpoLiso(x, y, z) {
    var a = abs(x), q = max(ler(cheio, x, y), 0.001), h = z - dobra(x, y), punho = suaveEntre(3.6, 6, a) * suaveEntre(1.6, -2.4, y);
    // De frente é quase plano, com as asas a descair; atrás enche a palma da mão.
    var T = h > 0 ? 1.46 - 0.007 * x * x + 0.14 * punho : 1.62 + 0.62 * punho;
    var w = h / T, r = Math.sqrt(q * q + w * w);
    return (r - 1) * r / Math.sqrt(q * q / (LARGO * LARGO) + w * w / (T * T));
  }
  function corpo(x, y, z) {
    var a = abs(x), d = corpoLiso(x, y, z);
    var poco = max(hyp(a - ANALOGICO.x, y - ANALOGICO.y) - 1.2, 0.2 - z);
    return corta(d, -poco, 0.16);
  }
  /* Uma peça assente no corpo: segue-lhe a curva, sobe `alto` e tem o contorno
   * `forma`. A sombra à volta vem de ficar enterrada. */
  function assente(d, forma, alto, macio) { return corta(corta(d - alto, forma, macio), -(d + 0.5), 0.05); }

  function braco(u, v) {           // um dos quatro da cruzeta, com o bico para o centro
    var canto = 0.13, qx = abs(u) - 0.45 + canto, qy = abs(v) - 0.52 + canto;
    var caixote = hyp(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - canto;
    return corta(caixote, (abs(u) - (v + 0.6)) * 0.7, 0.1);
  }
  function daCruzeta(sx, sy) {
    return function (x, y, z) {
      var px = x - CRUZETA.x - sx * 0.86, py = y - CRUZETA.y - sy * 0.86;
      var v = px * sx + py * sy, u = px * sy - py * sx;
      // A ponta de fora é mais alta do que o meio: é o que o polegar sente.
      return assente(corpoLiso(x, y, z), braco(u, v), 0.1 + 0.05 * v, 0.09);
    };
  }
  function daFace(sx, sy) {
    return function (x, y, z) {
      var r = hyp(x - FACE.x - sx * 1.13, y - FACE.y - sy * 1.13);
      return assente(corpoLiso(x, y, z), r - 0.53, 0.17 - 0.12 * r * r, 0.09);
    };
  }
  function pastilha(cx, cy, hx, hy, r, alto, inclina) {
    return function (x, y, z) {
      var px = x - cx, py = y - cy, u = px + py * inclina;
      return assente(corpoLiso(x, y, z), rectangulo(u, py, hx, hy, r), alto, 0.05);
    };
  }
  function touchpad(x, y, z) {
    var forma = rectangulo(x / (1 + (y - 2.6) * 0.05), y - 2.75, 2.8, 2, 0.5);
    // Dobra para cima da borda, e acaba aí.
    return corta(assente(corpoLiso(x, y, z), forma, 0.045, 0.05), -0.34 - z, 0.1);
  }
  // Os de cima seguem o contorno: `borda` é a altura acima dele.
  function ombro(lado) {
    return function (x, y, z) {
      var px = x * lado - 5.5, b = borda(x, y);
      return caixa(px, b - 0.04, z - 0.36, 1.5, 0.3, 0.5, 0.2);
    };
  }
  function gatilho(lado) {
    return function (x, y, z) {
      var px = x * lado - 5.42, b = borda(x, y) * 0.92;
      // O perfil de lado: sobe, arredonda e acaba numa aba virada para fora.
      var cima = rectangulo(b - 0.1, z + 1.2, 0.72, 0.82, 0.5), aba = rectangulo(b - 0.42 - (z + 2.1) * -0.22, z + 2.15, 0.2, 0.72, 0.18);
      var perfil = corta(junta(cima, aba, 0.7), 1.5 - hyp(b - 2.12, z + 1.62), 0.3);
      var dx = abs(px) - 1.4 + 0.1 * max(0, -z - 1.4), r = 0.16;
      return hyp(max(perfil + r, 0), max(dx + r, 0)) + min(max(perfil, dx) + r, 0) - r;
    };
  }
  // Em coordenadas próprias, com a origem no eixo onde roda.
  function analogico(x, y, z) {
    var r = hyp(x, y);
    var base = (hyp(r, z / 0.8) - 1.06) * 0.84;
    var haste = max(r - 0.42 - 0.1 * max(0, 1.3 - z), abs(z - 0.8) - 0.75);
    // A tampa é um cogumelo: direita por fora, a fechar por baixo e côncava em cima.
    var fora = max(r - 0.97, (r - 0.5 - (z - 1.18) * 1.5) * 0.55), alto = abs(z - 1.56) - 0.24;
    var tampa = hyp(max(fora + 0.1, 0), max(alto + 0.1, 0)) + min(max(fora, alto) + 0.1, 0) - 0.1;
    tampa = corta(tampa, 2.3 - hyp(x, y, z - 3.98), 0.06);
    return junta(junta(base, haste, 0.16), tampa, 0.12);
  }

  // ── Da função aos triângulos ────────────────────────────────────────────

  function malha(f, b, h, cena) {
    var nx = Math.ceil((b[1] - b[0]) / h) + 1, ny = Math.ceil((b[3] - b[2]) / h) + 1, nz = Math.ceil((b[5] - b[4]) / h) + 1;
    var v = new Float32Array(nx * ny * nz), p = 0, i, j, k;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) v[p++] = f(b[0] + i * h, b[2] + j * h, b[4] + k * h);

    var celula = new Int32Array(nx * ny * nz).fill(-1), pos = [], ind = [], passo = [1, nx, nx * ny];
    for (k = 0; k < nz - 1; k++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var o = i + nx * (j + ny * k), sx = 0, sy = 0, sz = 0, n = 0, dentro = 0, c;
      for (c = 0; c < 8; c++) if (v[o + (c & 1) + (c >> 1 & 1) * nx + (c >> 2) * passo[2]] < 0) dentro++;
      if (!dentro || dentro === 8) continue;
      // O vértice da célula é a média dos sítios onde a superfície lhe corta as arestas.
      for (var eixo = 0; eixo < 3; eixo++) for (c = 0; c < 4; c++) {
        var e1 = (eixo + 1) % 3, e2 = (eixo + 2) % 3, q = [0, 0, 0];
        q[e1] = c & 1; q[e2] = c >> 1;
        var a0 = o + q[0] + q[1] * nx + q[2] * passo[2], va = v[a0], vb = v[a0 + passo[eixo]];
        if (va < 0 === vb < 0) continue;
        q[eixo] = va / (va - vb);
        sx += q[0]; sy += q[1]; sz += q[2]; n++;
      }
      celula[o] = pos.length / 3;
      pos.push(b[0] + (i + sx / n) * h, b[2] + (j + sy / n) * h, b[4] + (k + sz / n) * h);
    }
    for (k = 1; k < nz - 1; k++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
      var w = i + nx * (j + ny * k), aqui = v[w] < 0;
      for (var ex = 0; ex < 3; ex++) {
        if (aqui === v[w + passo[ex]] < 0) continue;
        var u1 = passo[(ex + 1) % 3], u2 = passo[(ex + 2) % 3];
        var A = celula[w], B = celula[w - u1], C = celula[w - u1 - u2], D = celula[w - u2];
        if (aqui) ind.push(A, B, C, A, C, D); else ind.push(A, C, B, A, D, C);
      }
    }

    // Cada vértice vai mesmo para cima da superfície, e a normal sai da função:
    // a grelha só dá a ligação entre eles, e não se vê.
    var total = pos.length / 3, dados = new Float32Array(total * 7), e = 0.012;
    for (i = 0; i < total; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz, g;
      for (var volta = 0; volta < 3; volta++) {
        gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
        g = hyp(gx, gy, gz) || 1;
        if (volta < 2) { var d = f(x, y, z) * 2 * e / g * 0.9; x -= gx / g * d; y -= gy / g * d; z -= gz / g * d; }
      }
      gx /= g; gy /= g; gz /= g;
      // Quanta luz chega ali: anda-se para fora e vê-se quão perto está o resto.
      var sombra = 0;
      [[0.16, 0.9], [0.4, 0.55], [0.9, 0.32]].forEach(function (s) {
        var livre = cena(x + gx * s[0], y + gy * s[0], z + gz * s[0]);
        sombra += max(0, s[0] - livre) / s[0] * s[1];
      });
      dados.set([x, y, z, gx, gy, gz, max(0.12, 1 - sombra * 0.75)], i * 7);
    }
    return { dados: dados, indices: new Uint32Array(ind) };
  }

  // ── As peças ────────────────────────────────────────────────────────────
  // `botao` é o número na Gamepad API. `anda` é para onde vai ao carregar.

  var MATERIAL = { corpo: 0, claro: 1, preto: 2, touchpad: 3, face: 4, analogico: 5, aro: 6 };

  function pecas() {
    function emVolta(cx, cy, r) { return [cx - r, cx + r, cy - r, cy + r, 0.2, 2.3]; }
    var l = [{ nome: 'corpo', f: corpo, b: [-8.4, 8.4, -6.8, 4.6, -3.9, 2], h: 0.12, mat: 'corpo' }];
    [[12, 0, 1], [13, 0, -1], [14, -1, 0], [15, 1, 0]].forEach(function (d) {
      l.push({ botao: d[0], f: daCruzeta(d[1], d[2]), b: emVolta(CRUZETA.x + d[1] * 0.86, CRUZETA.y + d[2] * 0.86, 0.74), h: 0.042, mat: 'claro', anda: [0, 0, -0.08],
        simbolo: 'seta', cx: CRUZETA.x + d[1] * 1.02, cy: CRUZETA.y + d[2] * 1.02, r: 0.19, gira: Math.atan2(d[1], d[2]) });
    });
    [[0, 0, -1], [1, 1, 0], [2, -1, 0], [3, 0, 1]].forEach(function (d) {
      var cx = FACE.x + d[1] * 1.13, cy = FACE.y + d[2] * 1.13;
      l.push({ botao: d[0], f: daFace(d[1], d[2]), b: emVolta(cx, cy, 0.74), h: 0.042, mat: 'face', anda: [0, 0, -0.13], simbolo: 'face' + d[0], cx: cx, cy: cy, r: 0.46 });
    });
    l.push({ botao: 8, f: pastilha(-3.74, 2.5, 0.13, 0.4, 0.12, 0.08, 0.14), b: emVolta(-3.74, 2.5, 0.6), h: 0.032, mat: 'claro', anda: [0, 0, -0.06] });
    l.push({ botao: 9, f: pastilha(3.74, 2.5, 0.13, 0.4, 0.12, 0.08, -0.14), b: emVolta(3.74, 2.5, 0.6), h: 0.032, mat: 'claro', anda: [0, 0, -0.06] });
    l.push({ botao: 16, f: function (x, y, z) { return assente(corpoLiso(x, y, z), hyp(x, y + 1.18) - 0.5, 0.06, 0.06); }, b: emVolta(0, -1.18, 0.75), h: 0.042, mat: 'preto', anda: [0, 0, -0.04], simbolo: 'mascote', cx: 0, cy: -1.18, r: 0.46 });
    l.push({ nome: 'mudo', f: pastilha(0, -2.08, 0.34, 0.09, 0.08, 0.045, 0), b: emVolta(0, -2.08, 0.56), h: 0.032, mat: 'preto' });
    l.push({ botao: 17, f: touchpad, b: [-3.3, 3.3, 0.5, 4.5, -0.6, 1.9], h: 0.055, mat: 'touchpad', anda: [0, 0, -0.025] });
    [-1, 1].forEach(function (lado) {
      var ax = lado * ANALOGICO.x, ay = ANALOGICO.y;
      l.push({ nome: 'aro', f: function (x, y, z) { return assente(corpoLiso(x, y, z), abs(hyp(x - ax, y - ay) - 1.3) - 0.12, 0.05, 0.08); },
        b: [ax - 1.6, ax + 1.6, ay - 1.6, ay + 1.6, 0.2, 1.9], h: 0.05, mat: 'aro' });
      var b = lado < 0 ? [-7.5, -3.7] : [3.7, 7.5];
      l.push({ botao: lado < 0 ? 4 : 5, f: ombro(lado), b: b.concat([1.9, 4.5, -0.4, 1.1]), h: 0.06, mat: 'preto', anda: [0, -0.1, -0.03] });
      l.push({ botao: lado < 0 ? 6 : 7, f: gatilho(lado), b: b.concat([1.4, 5.1, -3.1, -0.2]), h: 0.06, mat: 'preto', gatilho: true });
      l.push({ botao: lado < 0 ? 10 : 11, f: analogico, b: [-1.3, 1.3, -1.3, 1.3, -1.05, 2.1], h: 0.055, mat: 'analogico', analogico: lado < 0 ? 0 : 2, em: [lado * ANALOGICO.x, ANALOGICO.y, 0.32], anda: [0, 0, -0.12] });
    });
    return l;
  }

  /* Todas as malhas, por ordem. Entre cada uma respira-se: sem trabalhador, é a
   * página que está a fazer isto. */
  async function modelar() {
    preparar();
    var todas = pecas();
    var cena = function (x, y, z) {
      var d = corpo(x, y, z);
      for (var i = 1; i < todas.length; i++) {
        var p = todas[i], b = p.b, e = p.em || [0, 0, 0], px = x - e[0], py = y - e[1], pz = z - e[2];
        if (px < b[0] - 1 || px > b[1] + 1 || py < b[2] - 1 || py > b[3] + 1 || pz < b[4] - 1 || pz > b[5] + 1) continue;
        d = min(d, p.f(px, py, pz));
      }
      return d;
    };
    var malhas = [];
    for (var i = 0; i < todas.length; i++) {
      var p = todas[i], e = p.em || [0, 0, 0];
      malhas.push(malha(p.f, p.b, p.h, function (x, y, z) { return cena(x + e[0], y + e[1], z + e[2]); }));
      await espera();
    }
    return { malhas: malhas, preto: campoDe(PRETO, 0.05) };
  }
  function espera() { return new Promise(function (r) { setTimeout(r, 0); }); }

  if (!NA_PAGINA) {
    self.onmessage = function () {
      modelar().then(function (m) {
        var levar = [m.preto.d.buffer];
        m.malhas.forEach(function (x) { levar.push(x.dados.buffer, x.indices.buffer); });
        self.postMessage(m, levar);
      }, function (e) { self.postMessage({ erro: String(e) }); });
    };
    return;
  }

  // As malhas guardam-se: da segunda vez em diante aparece logo.
  var feitas = null;
  function malhas() {
    if (!feitas) {
      feitas = new Promise(function (certo, errado) {
        var t = new Worker('/js/tv_comando3d.js');
        t.onmessage = function (e) { t.terminate(); if (e.data.erro) errado(new Error(e.data.erro)); else certo(e.data); };
        t.onerror = function () { t.terminate(); errado(new Error('trabalhador')); };
        t.postMessage(1);
      }).catch(modelar);
      feitas.catch(function () { feitas = null; });
    }
    return feitas;
  }

  // ── Símbolos, desenhados numa tela pequena ──────────────────────────────

  function simbolo(nome, familia, mascote) {
    var c = document.createElement('canvas'), n = c.width = c.height = 128, g = c.getContext('2d');
    g.translate(n / 2, n / 2);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 9; g.lineJoin = g.lineCap = 'round';
    if (nome === 'seta') { g.beginPath(); g.moveTo(0, -30); g.lineTo(34, 26); g.lineTo(-34, 26); g.closePath(); g.fill(); return c; }
    if (nome === 'mascote') { if (mascote.naturalWidth) g.drawImage(mascote, -52, -52, 104, 104); return c; }
    var b = Number(nome.slice(4)), letras = { xbox: 'ABXY', nintendo: 'BAYX' }[familia];
    if (letras) {
      g.font = '700 84px Inter,"Segoe UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(letras[b], 0, 5);
      return c;
    }
    g.beginPath();
    if (b === 0) { g.moveTo(-27, -27); g.lineTo(27, 27); g.moveTo(27, -27); g.lineTo(-27, 27); }
    else if (b === 1) g.arc(0, 0, 32, 0, Math.PI * 2);
    else if (b === 2) g.rect(-28, -28, 56, 56);
    else { g.moveTo(0, -35); g.lineTo(34, 24); g.lineTo(-34, 24); g.closePath(); }
    g.stroke();
    return c;
  }

  // ── Os programas da placa ───────────────────────────────────────────────

  var VERTICE = '#version 300 es\n' +
    'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aLuz;' +
    'uniform highp mat4 uProj,uMundo,uPeca,uLuz; out vec3 vPos,vNor,vObj,vSombra; out float vLuz;' +
    'void main(){ vec4 p=uPeca*vec4(aPos,1.); vObj=aPos; vec4 m=uMundo*p; vPos=m.xyz; vNor=mat3(uMundo)*mat3(uPeca)*aNor; vLuz=aLuz;' +
    ' vec4 l=uLuz*vec4(m.xyz+normalize(vNor)*.1,1.); vSombra=l.xyz*.5+.5; gl_Position=uProj*m; }';

  var V_SOMBRA = '#version 300 es\nlayout(location=0) in vec3 aPos; uniform highp mat4 uMundo,uPeca,uLuz; void main(){ gl_Position=uLuz*uMundo*uPeca*vec4(aPos,1.); }';
  var F_SOMBRA = '#version 300 es\nprecision mediump float; void main(){}';

  // A luz principal, em cima à esquerda. É dela que saem as sombras.
  var LUZ = (function () { var v = [-0.5, 0.78, 0.66], n = hyp(v[0], v[1], v[2]); return v.map(function (c) { return c / n; }); })();

  var FRAGMENTO = '#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n' + [
    'in vec3 vPos,vNor,vObj,vSombra; in float vLuz; out vec4 cor;',
    'uniform highp mat4 uMundo,uPeca; uniform int uMat; uniform float uCarregado,uTestado,uTemSimbolo; uniform vec3 uDestaque,uOlho; uniform vec4 uSimb;',
    'uniform sampler2D uTex,uPreto; uniform sampler2DShadow uMapa;',
    'const vec3 L1=vec3(' + LUZ.map(function (c) { return c.toFixed(5); }).join(',') + ');',
    // Um estúdio de fotografia: uma caixa de luz grande em cima à esquerda, uma
    // faixa alta à direita, outra por trás que desenha a silhueta no escuro. Nos
    // materiais polidos vêem-se as próprias caixas reflectidas.
    'float janela(vec3 d,vec3 f,vec3 l,vec2 t,float m){ vec3 c=normalize(cross(f,l)); float k=dot(d,f); if(k<=0.) return 0.;',
    ' vec2 p=abs(vec2(dot(d,l),dot(d,c))/k)-t; return (1.-smoothstep(-m,m,p.x))*(1.-smoothstep(-m,m,p.y)); }',
    'vec3 reflexo(vec3 d,float r){ float m=.03+r*1.5, e=1./(1.+r*2.2);',
    ' vec3 c=mix(vec3(.018,.019,.024),vec3(.17,.18,.21),smoothstep(-.6,1.,d.y));',
    ' c+=vec3(1.,.975,.94)*janela(d,L1,normalize(vec3(.8,.6,-.1)),vec2(.62,.42),m)*3.1*e;',
    ' c+=vec3(.74,.84,1.)*janela(d,normalize(vec3(.95,.12,.42)),vec3(0.,1.,0.),vec2(.95,.16),m)*2.2*e;',
    ' c+=mix(vec3(1.),uDestaque,.3)*janela(d,normalize(vec3(.12,.62,-.8)),vec3(1.,0.,0.),vec2(1.3,.24),m)*3.4*e;',
    ' return c; }',
    'vec3 difusaDe(vec3 n,float sombra){',
    ' vec3 c=mix(vec3(.035,.037,.047),vec3(.20,.212,.24),smoothstep(-1.,1.,n.y*.8+n.z*.3));',
    ' c+=vec3(1.,.975,.94)*pow(max(dot(n,L1)*.9+.1,0.),1.6)*.92*sombra;',
    ' c+=vec3(.74,.84,1.)*max(dot(n,normalize(vec3(.95,.12,.42)))*.8+.2,0.)*.2;',
    ' c+=mix(vec3(1.),uDestaque,.3)*max(dot(n,normalize(vec3(.12,.62,-.8))),0.)*.55; return c; }',
    'float acaso(vec3 p){ return fract(sin(dot(floor(p),vec3(12.99,78.23,37.72)))*43758.55); }',
    'float sombraDe(){ float s=0., a=acaso(vec3(gl_FragCoord.xy,1.))*6.283; mat2 g=mat2(cos(a),sin(a),-sin(a),cos(a));',
    ' for(int i=0;i<12;i++){ float f=float(i); vec2 o=g*vec2(cos(f*2.4),sin(f*2.4))*sqrt((f+.5)/12.)*.0105; s+=texture(uMapa,vec3(vSombra.xy+o,vSombra.z-.0016)); } return s/12.; }',
    'float costura(vec2 p){ return texture(uPreto,vec2(abs(p.x)/9.6,(p.y+8.)/14.)).r; }',
    'float traco(vec2 p,vec2 a,vec2 b){ vec2 v=b-a; return length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.)); }',
    'void main(){',
    ' vec3 N=normalize(vNor), V=normalize(uOlho-vPos); float luz=vLuz, aspero=.46, brilho=.04, verniz=0.; vec3 base=vec3(.68,.69,.715), emite=vec3(0.);',
    ' float x=abs(vObj.x), y=vObj.y; mat3 M=mat3(uMundo)*mat3(uPeca);',
    ' if(uMat==0){',
    '  float meio=-.05-.042*pow(max(-y-.6,0.),2.)*smoothstep(3.,5.6,x)-.022*pow(max(y-1.4,0.),2.), h=vObj.z-meio;',
    '  float corte=mix(-.1,.06,smoothstep(3.1,3.8,y)), d=max(costura(vObj.xy),corte-h), aa=fwidth(d)*.8+.002, preto=smoothstep(aa,-aa,d);',
    '  vec2 g=vec2(costura(vObj.xy+vec2(.04,0.))-costura(vObj.xy-vec2(.04,0.)),costura(vObj.xy+vec2(0.,.04))-costura(vObj.xy-vec2(0.,.04)))/.08;',
    // As duas cascas encontram-se num vinco, com a aresta de cada lado a apanhar luz.
    '  float vinco=exp(-d*d/.0016)*step(corte,h); N=normalize(N-M*vec3(g,0.)*sign(d)*vinco*.75);',
    '  luz*=1.-.8*exp(-d*d/.0005)*step(corte,h);',
    '  base=mix(base,vec3(.021,.022,.026),preto); aspero=mix(.46,.36,preto);',
    '  if(y>3.){ float cabo=length(max(abs(vec2(vObj.x,vObj.z+.72))-vec2(.3,.02),0.))-.1, e=smoothstep(.015,-.015,cabo); base=mix(base,vec3(.010),e); luz*=mix(1.,.2,e); }',
    '  float atras=abs(h+.42); luz*=mix(1.,mix(.3,1.,smoothstep(.012,.04,atras)),1.-preto);',
    '  float grao=acaso(vObj*34.)-.5; N=normalize(N+grao*mix(.035,.012,preto));',
    // Na parte de trás a textura é mais grossa: é a que agarra.
    '  N=normalize(N+(acaso(vObj*15.)-.5)*.10*smoothstep(-.5,-.75,h)*(1.-preto));',
    '  if(h>.2){',
    '   float lado=2.8*(1.+(y-2.6)*.05)+.105, b=abs(x-lado), corre=smoothstep(.95,1.5,y)*smoothstep(4.15,3.85,y);',
    '   emite+=mix(uDestaque,vec3(1.),.25*smoothstep(.03,.0,b))*smoothstep(.052,.03,b)*corre*3.4;',
    '   emite+=uDestaque*exp(-b*b/.03)*corre*.16;',                        // a luz que se espalha à volta
    '   vec2 q=vec2(vObj.x,y-.02); vec2 f=fract(q/.17)-.5; if(abs(q.x)<.51&&abs(q.y)<.17) luz*=mix(.06,1.,smoothstep(.2,.3,length(f)));',
    '   for(int i=-2;i<=2;i++) emite+=vec3(.9,.95,1.)*smoothstep(.034,.018,max(abs(vObj.x-float(i)*.2)-.045,abs(y-.46)))*.9*(abs(i)==1?0.:1.);',
    '   vec2 s=vec2(x-3.83,y-3.14); float m=min(min(traco(s,vec2(-.1,.07),vec2(.1,.07)),traco(s,vec2(-.1,0.),vec2(.1,0.))),traco(s,vec2(-.1,-.07),vec2(.1,-.07)));',
    '   if(vObj.x<0.) m=min(traco(s,vec2(0.,-.07),vec2(0.,.09)),min(traco(s,vec2(-.11,-.04),vec2(-.07,.06)),traco(s,vec2(.11,-.04),vec2(.07,.06))));',
    '   base=mix(base,vec3(.16,.17,.19),smoothstep(.026,.012,m));',
    '  }',
    ' } else if(uMat==1){ base=vec3(.69,.70,.725); aspero=.3; verniz=.5; }',
    ' else if(uMat==2){ base=vec3(.021,.022,.026); aspero=.3; }',
    ' else if(uMat==6){ base=vec3(.024,.025,.029); aspero=.16; }',
    ' else if(uMat==3){ base=vec3(.68,.69,.715); aspero=.4; N=normalize(N+(acaso(vObj*40.)-.5)*.028); }',
    ' else if(uMat==4){ base=vec3(.60,.61,.65); aspero=.1; verniz=1.; }',
    ' else if(uMat==5){ base=vec3(.020,.021,.024); float r=length(vObj.xy), cima=step(1.3,vObj.z); aspero=mix(.34,.6,cima);',
    '  float anel=smoothstep(.72,.75,r)*smoothstep(.95,.91,r)*cima, lado=smoothstep(.93,.96,r)*cima, a=atan(vObj.y,vObj.x);',
    '  N=normalize(N+M*vec3(-vObj.y,vObj.x,0.)*(anel*.26*sin(a*84.)+lado*.3*sin(a*110.))); aspero=mix(aspero,.36,anel); }',
    ' if(uTemSimbolo>.5){ vec2 q=(vObj.xy-uSimb.xy)/uSimb.z; float c=cos(uSimb.w),s=sin(uSimb.w); q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);',
    '  if(max(abs(q.x),abs(q.y))<1.&&vObj.z>.3){ float m=texture(uTex,vec2(q.x,-q.y)*.5+.5).a; base=mix(base,uMat==2?vec3(.75):vec3(.075,.08,.095),m*(uMat==4?.92:.8)); emite+=uDestaque*m*uCarregado*1.5; } }',
    ' float sombra=sombraDe()*smoothstep(-.02,.3,dot(normalize(vNor),L1)), nv=max(dot(N,V),0.); vec3 R=reflect(-V,N);',
    ' base=mix(base,uDestaque*.9,uCarregado*.85); vec3 difusa=base*difusaDe(N,sombra)*luz;',
    ' float fr=brilho+(1.-brilho)*pow(1.-nv,5.)*(1.-aspero*.7), tapa=smoothstep(.12,.85,luz)*mix(.6,1.,sombra);',
    ' vec3 especular=reflexo(R,aspero*aspero)*fr*tapa;',
    ' float fv=.05+.95*pow(1.-nv,5.); especular+=reflexo(reflect(-V,normalize(vNor)),.004)*fv*verniz*tapa;',
    // Carregado acende; já testado fica com a cor por dentro.
    ' vec3 c=difusa+especular+emite+uDestaque*(uCarregado*(.22+.6*pow(1.-nv,2.))+uTestado*(1.-uCarregado)*(uMat==2||uMat==5?.22:1.)*(.07+.22*pow(1.-nv,2.5)));',
    ' c*=1.08; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));',
    ' cor=vec4(c+(acaso(vec3(gl_FragCoord.xy,7.))-.5)/255.,1.); }'
  ].join('\n');

  // ── Matrizes ────────────────────────────────────────────────────────────

  function vezes(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var l = 0; l < 4; l++) o[c * 4 + l] = a[l] * b[c * 4] + a[4 + l] * b[c * 4 + 1] + a[8 + l] * b[c * 4 + 2] + a[12 + l] * b[c * 4 + 3];
    return o;
  }
  function mover(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
  function rodarX(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
  function rodarY(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
  function perspectiva(campo, aspecto, perto, longe) {
    var f = 1 / Math.tan(campo / 2), o = new Float32Array(16);
    o[0] = f / aspecto; o[5] = f; o[10] = (longe + perto) / (perto - longe); o[11] = -1; o[14] = 2 * longe * perto / (perto - longe);
    return o;
  }

  // ── O desenho ───────────────────────────────────────────────────────────

  function corDoCss(valor) {
    var c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#0a60d6'; c.fillStyle = valor;
    c.fillRect(0, 0, 1, 1);
    var d = c.getImageData(0, 0, 1, 1).data;
    return [0, 1, 2].map(function (i) { return Math.pow(d[i] / 255, 2.2); });
  }

  // Do lado da luz, para o mapa de sombras: uma caixa de 22 cm à volta do comando.
  var DA_LUZ = (function () {
    var f = LUZ, n = hyp(f[2], f[0]), r = [f[2] / n, 0, -f[0] / n], u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], e = 1 / 11, p = -1 / 14;
    return new Float32Array([r[0] * e, u[0] * e, f[0] * p, 0, r[1] * e, u[1] * e, f[1] * p, 0, r[2] * e, u[2] * e, f[2] * p, 0, 0, 0, 0, 1]);
  })();
  var MAPA = 1536;

  function criar(tela, familia, opcoes) {
    var o = opcoes || {}, deitado = o.lado ? -0.5 : -0.4, rodado = o.lado ? -0.36 : 0;
    var gl = tela.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) return null;

    function programa(vertice, fragmento, nomes) {
      var p = gl.createProgram(), U = { p: p };
      [[gl.VERTEX_SHADER, vertice], [gl.FRAGMENT_SHADER, fragmento]].forEach(function (s) {
        var sh = gl.createShader(s[0]);
        gl.shaderSource(sh, s[1]); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      nomes.forEach(function (n) { U[n] = gl.getUniformLocation(p, n); });
      return U;
    }
    var U = programa(VERTICE, FRAGMENTO, ['uProj', 'uMundo', 'uPeca', 'uLuz', 'uMat', 'uCarregado', 'uTestado', 'uTemSimbolo', 'uDestaque', 'uOlho', 'uSimb', 'uTex', 'uPreto', 'uMapa']);
    var S = programa(V_SOMBRA, F_SOMBRA, ['uMundo', 'uPeca', 'uLuz']);
    gl.useProgram(U.p);
    gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uPreto, 1); gl.uniform1i(U.uMapa, 2);
    gl.uniform3f(U.uOlho, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);

    var mapa = gl.createTexture(), alvo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, mapa);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, MAPA, MAPA);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, alvo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, mapa, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);

    var lista = [], vivo = true, pad = null, testados = {}, aberto = performance.now();
    var vista = { x: deitado, alvoX: deitado, arrasto: null, dX: 0, dY: 0 }, topoAte = 0, anterior = aberto;

    function subir(p, malha, mascote) {
      var v = { peca: p, n: malha.indices.length, carregado: 0, inclina: [0, 0], m: null };
      v.vao = gl.createVertexArray();
      gl.bindVertexArray(v.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, malha.dados, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 28, a[2]); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, malha.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      if (p.simbolo) {
        v.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, v.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, simbolo(p.simbolo, familia, mascote));
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      return v;
    }
    function subirCampo(c) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, c.nx, c.ny, 0, gl.RED, gl.FLOAT, c.d);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
        .forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
      gl.activeTexture(gl.TEXTURE0);
    }

    function valorDe(b) { return pad && pad.buttons[b] ? max(pad.buttons[b].value || 0, pad.buttons[b].pressed ? 1 : 0) : 0; }

    function quadro(agora) {
      if (!vivo) return;
      requestAnimationFrame(quadro);
      var dt = min(0.05, (agora - anterior) / 1000);
      anterior = agora;
      var escala = min(window.devicePixelRatio || 1, 2000 / max(1, tela.clientWidth));
      var w = Math.round(tela.clientWidth * escala), h = Math.round(tela.clientHeight * escala);
      if (!w || !h) return;
      if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
      if (o.ler) pad = o.ler();

      // Os botões de cima não se vêem de frente: o comando inclina-se para os mostrar.
      if ([4, 5, 6, 7].some(function (b) { return valorDe(b) > 0.1; })) topoAte = agora + 900;
      vista.alvoX = agora < topoAte ? 0.78 : deitado;
      var suave = 1 - Math.exp(-dt * 5);
      vista.x += (vista.alvoX - vista.x) * suave;
      if (!vista.arrasto) { vista.dX *= 1 - suave * 0.35; vista.dY *= 1 - suave * 0.35; }
      var entrada = Math.pow(max(0, 1 - (agora - aberto) / 1500), 3);
      var y = rodado + Math.sin(agora / 2600) * 0.2 + vista.dY - entrada * 3.4, x = vista.x + Math.sin(agora / 3400) * 0.03 + vista.dX;

      // De longe o bastante para caber tanto na largura como na altura.
      var longe = max(20.6 / (w / h) / 0.43, 14.9 / 0.43) + entrada * 14;
      var mundo = vezes(mover(0, 0.6, -longe), vezes(rodarX(x), rodarY(y))), daLuz = vezes(DA_LUZ, mover(0, -0.6, longe));

      var rapido = 1 - Math.exp(-dt * 28);
      lista.forEach(function (v) {
        var p = v.peca, quer = p.botao === undefined ? 0 : valorDe(p.botao), m = mover(0, 0, 0);
        v.carregado += (quer - v.carregado) * rapido;
        var c = v.carregado;
        if (p.gatilho) m = vezes(mover(0, 3, -0.55), vezes(rodarX(-c * 0.26), mover(0, -3, 0.55)));
        else if (p.anda) m = mover(p.anda[0] * c, p.anda[1] * c, p.anda[2] * c);
        if (p.em) {
          var ax = pad ? pad.axes[p.analogico] || 0 : 0, ay = pad ? pad.axes[p.analogico + 1] || 0 : 0;
          v.inclina[0] += (ax - v.inclina[0]) * rapido; v.inclina[1] += (ay - v.inclina[1]) * rapido;
          m = vezes(vezes(mover(p.em[0], p.em[1], p.em[2]), m), vezes(rodarY(v.inclina[0] * 0.36), rodarX(v.inclina[1] * 0.36)));
        }
        v.m = m;
      });

      gl.bindFramebuffer(gl.FRAMEBUFFER, alvo);
      gl.viewport(0, 0, MAPA, MAPA);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(S.p);
      gl.uniformMatrix4fv(S.uMundo, false, mundo);
      gl.uniformMatrix4fv(S.uLuz, false, daLuz);
      lista.forEach(function (v) {
        gl.uniformMatrix4fv(S.uPeca, false, v.m);
        gl.bindVertexArray(v.vao);
        gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0);
      });

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(U.p);
      gl.uniformMatrix4fv(U.uProj, false, perspectiva(0.42, w / h, 10, 90));
      gl.uniformMatrix4fv(U.uMundo, false, mundo);
      gl.uniformMatrix4fv(U.uLuz, false, daLuz);
      lista.forEach(function (v) {
        var p = v.peca;
        gl.uniformMatrix4fv(U.uPeca, false, v.m);
        gl.uniform1i(U.uMat, MATERIAL[p.mat]);
        gl.uniform1f(U.uCarregado, v.carregado);
        gl.uniform1f(U.uTestado, testados[p.botao] ? 1 : 0);
        gl.uniform1f(U.uTemSimbolo, v.tex ? 1 : 0);
        if (v.tex) { gl.uniform4f(U.uSimb, p.cx, p.cy, p.r, p.gira || 0); gl.bindTexture(gl.TEXTURE_2D, v.tex); }
        gl.bindVertexArray(v.vao);
        gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0);
      });
    }

    function agarrar(e) { vista.arrasto = [e.clientX, e.clientY]; tela.setPointerCapture(e.pointerId); }
    function arrastar(e) {
      if (!vista.arrasto) return;
      vista.dY += (e.clientX - vista.arrasto[0]) * 0.008; vista.dX += (e.clientY - vista.arrasto[1]) * 0.008;
      vista.arrasto = [e.clientX, e.clientY];
    }
    function largar() { vista.arrasto = null; }
    tela.addEventListener('pointerdown', agarrar);
    tela.addEventListener('pointermove', arrastar);
    tela.addEventListener('pointerup', largar);

    var pronto = (async function () {
      var mascote = new Image();
      mascote.src = '/img/logo_ludus.png';
      await mascote.decode().catch(function () {});
      var m = await malhas();
      if (!vivo) return;
      gl.useProgram(U.p);
      gl.uniform3fv(U.uDestaque, corDoCss(getComputedStyle(document.documentElement).getPropertyValue('--sl-accent').trim()));
      subirCampo(m.preto);
      lista = pecas().map(function (p, i) { return subir(p, m.malhas[i], mascote); });
      aberto = anterior = performance.now();
      requestAnimationFrame(quadro);
    })();

    return {
      pronto: pronto,
      pad: function (p) { pad = p; },
      marcar: function (botoes) { testados = botoes; },
      fechar: function () {
        vivo = false;
        var perder = gl.getExtension('WEBGL_lose_context');
        if (perder) perder.loseContext();
      }
    };
  }

  window.LudusComando3D = { criar: criar, preparar: malhas };
})();
