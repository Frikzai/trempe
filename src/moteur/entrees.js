// Entrées : clavier (codes physiques, donc AZERTY et QWERTY), souris avec verrouillage du pointeur, manette.
// Tampon d'actions : une action pressée reste « en attente » ~150 ms pour être consommée au bon moment.

const ACTIONS_CLAVIER = {
  KeyW: 'haut', ArrowUp: 'haut',
  KeyS: 'bas', ArrowDown: 'bas',
  KeyA: 'gauche', ArrowLeft: 'gauche',
  KeyD: 'droite', ArrowRight: 'droite',
  Space: 'esquive', ShiftLeft: 'esquive',
  KeyQ: 'q', KeyE: 'e', KeyR: 'r', KeyF: 'f', KeyC: 'verrou',
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4',
  KeyI: 'inventaire', Tab: 'inventaire', KeyP: 'rosace', KeyG: 'psautier',
  Escape: 'pause',
};
const ACTIONS_UI = new Set(['inventaire', 'rosace', 'psautier', 'pause']);
export const SLOTS_BARRE = ['g', 'd', 'q', 'e', 'r', 'f', '1', '2', '3', '4'];

export class Entrees {
  constructor(canvas) {
    this.canvas = canvas;
    this.tenu = new Set();          // actions maintenues
    this.tampon = new Map();        // action -> instant de pression (s)
    this.souris = { dx: 0, dy: 0, verrouille: false };
    this.sensibilite = 0.0022;
    this.maintenant = 0;
    this.manette = null;
    this.mode = 'clavier';
    this.axeMouv = { x: 0, y: 0 };
    this.axeCam = { x: 0, y: 0 };
    this.prevBoutons = [];
    this.actif = true;
    this.surPause = null;
    this.surAction = null; // actions d'interface (inventaire, Rosace, Psautier)
    // barre d'actions : chaque bouton porte une action (geste ou sort), réglée par le personnage
    this.barre = { g: 'taille', d: 'marteau', q: 'sort:boule', e: 'art', r: 'sort:foudre', f: 'trempe', 1: 'sort:couronne', 2: 'sort:pluie', 3: null, 4: null };
    this.stickDroit = { x: 0, y: 0 };
    this.etiquettes = { KeyQ: 'Q', KeyE: 'E', KeyR: 'R', KeyF: 'F' };
    if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then((m) => { for (const k of ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyI', 'KeyP', 'KeyG', 'KeyC']) { const v = m.get(k); if (v) this.etiquettes[k] = v.toUpperCase(); } }).catch(() => {});

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      const a = ACTIONS_CLAVIER[e.code];
      this.mode = 'clavier';
      if (!a) return;
      if (a === 'pause') { if (!e.repeat && this.surPause) this.surPause(); return; }
      if (ACTIONS_UI.has(a)) { if (!e.repeat && this.surAction) this.surAction(a); return; }
      if (!e.repeat) this.presser(a);
      this.tenu.add(a);
    });
    addEventListener('keyup', (e) => { const a = ACTIONS_CLAVIER[e.code]; if (a) this.tenu.delete(a); });
    addEventListener('blur', () => this.tenu.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      this.mode = 'clavier';
      if (!this.souris.verrouille && this.actif) { this.verrouiller(); }
      const a = e.button === 0 ? 'g' : e.button === 2 ? 'd' : e.button === 1 ? 'verrou' : null;
      if (a) { this.presser(a); this.tenu.add(a); }
      if (e.button === 1) e.preventDefault();
    });
    addEventListener('mouseup', (e) => {
      const a = e.button === 0 ? 'g' : e.button === 2 ? 'd' : null;
      if (a) this.tenu.delete(a);
    });
    addEventListener('mousemove', (e) => {
      if (!this.souris.verrouille) return;
      this.souris.dx += e.movementX; this.souris.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.souris.verrouille = document.pointerLockElement === canvas;
      if (!this.souris.verrouille && this.actif && this.surPerteVerrou) this.surPerteVerrou();
    });
    addEventListener('gamepadconnected', (e) => { this.manette = e.gamepad.index; });
    addEventListener('gamepaddisconnected', () => { this.manette = null; });
  }

  verrouiller() {
    try { const p = this.canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { const q = this.canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch {} }); }
    catch { /* certains navigateurs refusent l'option */ try { this.canvas.requestPointerLock(); } catch {} }
  }
  liberer() { if (document.pointerLockElement) document.exitPointerLock(); }

  presser(a) {
    this.tampon.set(a, this.maintenant);
    // une touche de barre « presse » aussi la compétence qui y est posée
    if (this.barre[a]) this.tampon.set(this.barre[a], this.maintenant);
  }
  /** Vrai si l'action a été pressée dans la fenêtre ; la consomme. */
  consommer(a, fenetre = 0.15) {
    const t = this.tampon.get(a);
    if (t === undefined) return false;
    if (this.maintenant - t > fenetre) { this.tampon.delete(a); return false; }
    this.tampon.delete(a); return true;
  }
  enAttente(a, fenetre = 0.15) { const t = this.tampon.get(a); return t !== undefined && this.maintenant - t <= fenetre; }
  oublier() { this.tampon.clear(); }

  /** À appeler une fois par image (temps réel). */
  lire(maintenant) {
    this.maintenant = maintenant;
    // clavier → axe de déplacement
    let x = 0, y = 0;
    if (this.tenu.has('gauche')) x -= 1;
    if (this.tenu.has('droite')) x += 1;
    if (this.tenu.has('haut')) y += 1;
    if (this.tenu.has('bas')) y -= 1;
    const n = Math.hypot(x, y) || 1;
    this.axeMouv.x = x / n; this.axeMouv.y = y / n;
    this.axeCam.x = this.souris.dx * this.sensibilite; this.axeCam.y = this.souris.dy * this.sensibilite;
    this.souris.dx = 0; this.souris.dy = 0;
    this.lireManette();
  }

  lireManette() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = this.manette !== null ? pads[this.manette] : null;
    if (!gp) for (const p of pads) if (p) { gp = p; this.manette = p.index; break; }
    if (!gp) return;
    this.gp = gp;
    const mort = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
    const lx = mort(gp.axes[0] || 0), ly = mort(gp.axes[1] || 0), rx = mort(gp.axes[2] || 0), ry = mort(gp.axes[3] || 0);
    if (Math.hypot(lx, ly) > 0.05) { this.axeMouv.x = lx; this.axeMouv.y = -ly; this.mode = 'manette'; }
    this.stickDroit.x = rx; this.stickDroit.y = ry;
    if (Math.hypot(rx, ry) > 0.05) {
      const courbe = (v) => Math.sign(v) * v * v;
      this.axeCam.x += courbe(rx) * 0.055; this.axeCam.y += courbe(ry) * 0.04; this.mode = 'manette';
    }
    const map = { 0: 'esquive', 2: 'g', 3: 'd', 1: 'f', 4: 'q', 5: 'e', 7: 'r', 6: '1', 12: '2', 14: '3', 15: '4', 13: 'verrou', 11: 'verrou', 9: 'pause', 8: 'inventaire' };
    gp.buttons.forEach((b, i) => {
      const a = map[i]; const p = b.pressed; const avant = this.prevBoutons[i];
      if (!a) { this.prevBoutons[i] = p; return; }
      if (p && !avant) {
        this.mode = 'manette';
        if (a === 'pause') { if (this.surPause) this.surPause(); }
        else if (ACTIONS_UI.has(a)) { if (this.surAction) this.surAction(a); }
        else { this.presser(a); this.tenu.add(a + '#pad'); }
      }
      if (!p && avant) this.tenu.delete(a + '#pad');
      this.prevBoutons[i] = p;
    });
  }
  maintenu(a) {
    if (this.tenu.has(a) || this.tenu.has(a + '#pad')) return true;
    for (const k of SLOTS_BARRE) if (this.barre[k] === a && (this.tenu.has(k) || this.tenu.has(k + '#pad'))) return true;
    return false;
  }
  /** Touche affichée pour un emplacement de barre (selon la disposition du clavier). */
  touche(slot) {
    if (this.mode === 'manette') return { g: 'X', d: 'Y', q: 'LB', e: 'RB', r: 'RT', f: 'B', 1: 'LT', 2: '▲', 3: '◀', 4: '▶' }[slot] || slot;
    return slot === 'g' ? 'Clic G' : slot === 'd' ? 'Clic D' : (this.etiquettes['Key' + String(slot).toUpperCase()] || String(slot).toUpperCase());
  }

  /** Vibration de la manette (haptique, pas du son). */
  vibrer(faible, fort, ms) {
    const gp = this.gp; if (!gp || !gp.vibrationActuator) return;
    try { gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, weakMagnitude: Math.min(1, faible), strongMagnitude: Math.min(1, fort) }); } catch {}
  }
}
