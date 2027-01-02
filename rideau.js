// Le rideau de la salle, dessiné par la carte graphique. Fermé au lancement, il s'ouvre quand l'appli est prête.
const rideau = (() => {
  const tissu = document.getElementById("rideau");
  const nom = document.getElementById("enseigne"), fantome = document.getElementById("mascotte"); // « Eidorys » projeté sur le rideau
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  const gl = matchMedia("(prefers-reduced-motion:reduce)").matches ? null : tissu.getContext("webgl", { antialias: false });

  const FORME = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const VELOURS = `
    precision highp float;
    uniform vec2 vue; uniform vec3 film;
    uniform float t, avance, de, vers, lampe, plis;
    void main() {
      vec2 p = gl_FragCoord.xy / vue;
      float y = 1. - p.y, cote = p.x < .5 ? -1. : 1., x = abs(p.x - .5) * 2.; // x : 0 au milieu, 1 au mur
      float a = clamp(avance * 1.4 - .4 * y * y, 0., 1.); // le bas du tissu traîne derrière le haut
      a = a < .5 ? 4. * a * a * a : 1. - pow(2. - 2. * a, 3.) / 2.;
      float bord = mix(de, vers, a);
      float ouvert = smoothstep(0., .12, bord);
      bord += ouvert * (sin(y * 6. + t * 2.) * .008 + sin(y * 2.6 - t * 1.4) * .012 * y);
      float large = max(1.04 - bord, .05), u = (x - bord) / large; // u : 0 au bord qui avance, 1 au mur

      // Plis : ronds sur le dessus, creusés entre eux. Resserrés quand le tissu se ramasse, libres vers le bas.
      float phi = 3.14159 * (u * plis + .16 * sin(u * plis * 1.9 + cote * 2.) + .13 * y * sin(y * 2.4 + t * .55 + u * 6. + cote));
      float haut = abs(sin(phi)), pente = cos(phi) * sign(sin(phi));
      vec3 n = normalize(vec3(-cote * pente * (.95 + bord * 1.3), .08, 1.));
      vec3 l = normalize(vec3((.5 - p.x) * 1.3, .35, .9));
      float jour = max(dot(n, l), 0.) * smoothstep(-.1, .75, haut);
      float reflet = pow(1. - n.z, 2.) * smoothstep(.1, .8, haut);

      vec2 d = (gl_FragCoord.xy - vue * vec2(.5, .53)) / (min(vue.x, vue.y) * .8);
      float rond = exp(-dot(d, d) * 1.5);
      float lum = (.2 + 1.05 * rond) * mix(.4, 1., smoothstep(0., .3, y)) * mix(1., .72, smoothstep(.8, 1., y));
      vec3 c = mix(vec3(.085, .01, .022), vec3(.72, .055, .085), jour * jour) * lum + vec3(.95, .2, .22) * reflet * .3 * lum;
      // La lumière du film éclaire le bord : un velours rouge ne renvoie presque que du rouge.
      c += (dot(film, vec3(.4)) * vec3(.8, .07, .09) * jour + film * vec3(.3, .16, .17) * reflet) * exp(-u * large * 4.) * ouvert;
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022;
      c = mix(vec3(.1098, .0235, .1255), c, lampe); // éteint : le noir de l'écran de lancement

      float px = 1.5 / vue.x, plein = smoothstep(-px, px, x - bord + px * 2.);
      float ombre = .6 * exp(-(bord - x) * 11.) * ouvert;
      gl_FragColor = vec4(c * plein, plein + (1. - plein) * ombre);
    }`;

  let place; // nom d'une variable du dessin → son adresse
  if (gl) {
    const prog = gl.createProgram();
    for (const [sorte, texte] of [[gl.VERTEX_SHADER, FORME], [gl.FRAGMENT_SHADER, VELOURS]]) {
      const s = gl.createShader(sorte);
      gl.shaderSource(s, texte);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, "a");
    gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      place = (n) => gl.getUniformLocation(prog, n);
    } else console.error(gl.getProgramInfoLog(prog));
  }

  let de = 0, vers = 0, depart = 0, duree = 1, allume = Infinity, film = [0, 0, 0], boucle = 0, arrive = () => {};
  function dessiner(t) {
    const avance = Math.min(1, Math.max(0, (t - depart) / duree));
    // Assez fin pour l'œil, sans dépasser ce qu'un téléphone dessine à pleine vitesse.
    const l = innerWidth, h = innerHeight, finesse = Math.min(devicePixelRatio, 2, Math.sqrt(2.4e6 / (l * h)));
    const [L, H] = [Math.round(l * finesse), Math.round(h * finesse)];
    if (tissu.width !== L || tissu.height !== H) gl.viewport(0, 0, (tissu.width = L), (tissu.height = H));
    gl.uniform2f(place("vue"), L, H);
    gl.uniform3fv(place("film"), film);
    const lampe = Math.min(1, Math.max(0, (t - allume) / 900));
    for (const [n, v] of Object.entries({ t: t / 1000, avance, de, vers, lampe: lampe * (2 - lampe), plis: Math.round(Math.min(11, Math.max(5, l / 90))) })) gl.uniform1f(place(n), v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (avance === 1) {
      arrive();
      if (vers >= 1) tissu.hidden = true;
      if (vers) return (boucle = 0); // ouvert : plus rien à dessiner
    }
    boucle = requestAnimationFrame(dessiner);
  }
  /** Tire le rideau. `cible` : 0 fermé, 1 disparu ; entre les deux, il reste ramassé sur les côtés. */
  function tirer(cible, ms) {
    tissu.classList.toggle("ferme", !cible);
    if (!place) return void (tissu.hidden = cible > 0);
    [de, vers, depart, duree] = [vers, cible && cible + 0.06, performance.now(), ms];
    tissu.hidden = false;
    boucle ||= requestAnimationFrame(dessiner);
    return new Promise((r) => (arrive = r));
  }

  const DOUX = "cubic-bezier(.2,.75,.2,1)";
  let pret; // le nom est net : le rideau peut s'ouvrir
  function projeterNom() {
    nom.hidden = fantome.hidden = false;
    for (const x of [...nom.getAnimations(), ...fantome.getAnimations()]) x.cancel();
    if (!place) return;
    const flou = { opacity: 0, filter: "blur(16px)", transform: "scale(1.22)" };
    fantome.animate([{ opacity: 0, transform: "translateY(3rem) scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 900, easing: DOUX, fill: "both" });
    return nom.animate([flou, { opacity: 1, filter: "blur(0px)", transform: "none" }], { duration: 1000, easing: DOUX, fill: "both" }).finished;
  }
  if (place) boucle = requestAnimationFrame(dessiner);
  nom.style.opacity = fantome.style.opacity = 0; // le logo arrive entier
  pret = Promise.race([Promise.all([document.fonts.load('1em "League Gothic"'), ...[...fantome.querySelectorAll("img")].map((x) => x.decode())]), attendre(1500)]).catch(() => {}).then(() => {
    nom.style.opacity = fantome.style.opacity = "";
    allume = performance.now();
    return projeterNom();
  });
  addEventListener("resize", () => place && !tissu.hidden && (boucle ||= requestAnimationFrame(dessiner)));

  return {
    pret: () => pret,
    async fermer() {
      if (tissu.classList.contains("ferme")) return;
      film = [0, 0, 0];
      await tirer(0, 700);
      pret = projeterNom();
    },
    /** `titre` : le « Eidorys » de la page, que le nom projeté rejoint. `couleur` : « rgb(…) » du film. */
    async ouvrir(cible, titre, couleur) {
      film = (couleur.match(/\d+/g) ?? [0, 0, 0]).map((x) => (x / 255) * 1.2);
      const [a, b, style] = [nom.getBoundingClientRect(), titre.getBoundingClientRect(), getComputedStyle(titre)];
      const taille = parseFloat(style.fontSize) / parseFloat(getComputedStyle(nom).fontSize);
      const la = `translate(${b.left - a.left}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${taille})`;
      titre.style.visibility = "hidden";
      const vol = place && nom.animate([{ transform: "none" }, { color: getComputedStyle(nom).color, offset: 0.36 }, { color: style.color, offset: 0.62 }, { transform: la, color: style.color }], { duration: 1150, easing: "cubic-bezier(.65,0,.2,1)", fill: "both" });
      // Eido rejoint sa place sur la page, ou s'éclipse avec le rideau.
      const siege = titre.parentElement.querySelector(":scope > [data-eido]"), c = fantome.getBoundingClientRect(), d = siege?.getBoundingClientRect();
      if (siege) siege.style.visibility = "hidden";
      if (place) fantome.animate([{ transform: "none", opacity: 1 }, siege ? { transform: `translate(${d.left - c.left}px,${d.bottom - c.bottom}px) scale(${d.width / c.width})`, opacity: 1 } : { transform: "translateY(4rem) scale(.8)", opacity: 0 }], { duration: siege ? 1150 : 600, easing: siege ? "cubic-bezier(.65,0,.2,1)" : "ease-in", fill: "both" });
      const fin = tirer(cible, 1700);
      await vol?.finished;
      titre.style.visibility = "";
      if (siege) siege.style.visibility = "";
      nom.hidden = fantome.hidden = true;
      await fin;
    },
  };
})();
