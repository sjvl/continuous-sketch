// gcode-v6.js — export G-code pour le Makelangelo 5 (machine A5)
//
// Copie conforme de plotter-slicer (utils/svgProcessing.js, utils/gcodeGenerator.js,
// constants/plotterConfig.js), pour obtenir le même G-code que
// « Télécharger SVG » puis chargement dans le slicer. Seules différences :
//   - G92 X0 Y-231 au lieu de G28 X Y : le stylo est posé à la main au home,
//     la machine ne bouge pas (MANUAL_Y_HOME_POS du firmware MKS A5) ;
//   - pas de pause M0 : le tracé part directement ;
//   - pas de G0 X0 Y0 à la fin : le stylo s'arrête où il est.
(function(){

// ========== plotterConfig.js ==========
const MACHINE_CONFIGS = {
  'A5': {
    width: 300,
    height: 400,
    name: 'Machine A5'
  }
};
const DEFAULT_MACHINE_CONFIG = MACHINE_CONFIGS['A5'];
const PLOTTER_MIN_X = -DEFAULT_MACHINE_CONFIG.width / 2;
const PLOTTER_MAX_X = DEFAULT_MACHINE_CONFIG.width / 2;
const PLOTTER_MIN_Y = -DEFAULT_MACHINE_CONFIG.height / 2;
const PLOTTER_MAX_Y = DEFAULT_MACHINE_CONFIG.height / 2;
const PLOTTER_WIDTH = DEFAULT_MACHINE_CONFIG.width;
const PLOTTER_HEIGHT = DEFAULT_MACHINE_CONFIG.height;

// Position du home déclarée à la machine (firmware MKS A5 : MANUAL_X/Y_HOME_POS)
const HOME_X = 0;
const HOME_Y = -231;

// ========== svgProcessing.js ==========

/**
 * Normalise une couleur en famille de couleur simplifiée (basée sur la teinte HSL)
 * @param {string} color - Couleur au format hex, rgb, hsl ou nom CSS
 * @returns {string} Famille de couleur : black, white, gray, red, orange, yellow, green, blue, purple, pink, brown
 */
function normalizeColor(color) {
  // Noms CSS courants → RGB (pour les SVG qui utilisent des noms de couleur)
  const cssNamedColors = {
    black: [0,0,0], white: [255,255,255], red: [255,0,0],
    green: [0,128,0], blue: [0,0,255], yellow: [255,255,0],
    orange: [255,165,0], purple: [128,0,128], pink: [255,192,203],
    gray: [128,128,128], grey: [128,128,128], brown: [165,42,42],
    cyan: [0,255,255], magenta: [255,0,255], navy: [0,0,128],
    teal: [0,128,128], lime: [0,255,0], olive: [128,128,0],
    coral: [255,127,80], crimson: [220,20,60], gold: [255,215,0],
    violet: [238,130,238], beige: [245,245,220], tan: [210,180,140],
    darkred: [139,0,0], darkgreen: [0,100,0], darkblue: [0,0,139],
    darkgray: [169,169,169], darkgrey: [169,169,169],
    lightgray: [211,211,211], lightgrey: [211,211,211],
    lightblue: [173,216,230], lightgreen: [144,238,144],
    skyblue: [135,206,235], hotpink: [255,105,180],
    indigo: [75,0,130], maroon: [128,0,0], aqua: [0,255,255],
    salmon: [250,128,114], sienna: [160,82,45], khaki: [240,230,140],
  };

  function hexToRgb(hex) {
    const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
    hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
      parseInt(result[1], 16),
      parseInt(result[2], 16),
      parseInt(result[3], 16)
    ] : null;
  }

  function hslToRgb(h, s, l) {
    h /= 360; s /= 100; l /= 100;
    function hue2rgb(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1/6) return p + (q - p) * 6 * t;
      if (t < 1/2) return q;
      if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
      return p;
    }
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l * 100];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return [h * 360, s * 100, l * 100];
  }

  function classifyByHue(h, s, l) {
    // 1. Noir et blanc en priorité (indépendamment de la teinte et saturation)
    if (l < 25) return 'black';
    if (l > 90) return 'white';
    // 2. Gris (saturation très faible)
    if (s < 12) return 'gray';
    // 3. Brown : teinte chaude, saturation modérée, luminosité basse
    if (h >= 15 && h < 45 && s < 60 && l < 40) return 'brown';
    // 4. Classification par teinte
    if (h < 15 || h >= 345) return 'red';
    if (h < 45)  return 'orange';
    if (h < 65)  return 'yellow';
    if (h < 170) return 'green';
    if (h < 260) return 'blue';
    if (h < 290) return 'purple';
    return 'pink'; // 290-345
  }

  try {
    const normalizedInput = color.toLowerCase().trim();

    // Convertir en RGB selon le format
    let rgb;

    if (normalizedInput.startsWith('#')) {
      rgb = hexToRgb(normalizedInput);
    } else if (normalizedInput.startsWith('rgb')) {
      const values = normalizedInput.match(/\d+/g);
      rgb = values ? values.slice(0, 3).map(Number) : null;
    } else if (normalizedInput.startsWith('hsl')) {
      const values = normalizedInput.match(/\d+/g);
      if (values) {
        const [h, s, l] = values.map(Number);
        rgb = hslToRgb(h, s, l);
      }
    } else if (cssNamedColors[normalizedInput]) {
      rgb = cssNamedColors[normalizedInput];
    }

    if (!rgb) return 'black';

    const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    return classifyByHue(h, s, l);
  } catch (error) {
    console.warn('Color normalization failed:', error);
    return 'black';
  }
}

/**
* Extrait la couleur de stroke d'un élément SVG en remontant l'arbre DOM
* @param {Element} element - Élément SVG
* @returns {string} Nom de la couleur normalisée
*/
function getStrokeColor(element) {
  let currentElement = element;

  // Remonter l'arbre DOM jusqu'à trouver un stroke ou atteindre la racine
  while (currentElement && currentElement.tagName !== 'svg') {
    // Vérifier d'abord le style inline
    const style = currentElement.getAttribute('style');
    if (style) {
      const strokeMatch = style.match(/stroke:\s*([^;]+)/);
      if (strokeMatch && strokeMatch[1] !== 'none') {
        return normalizeColor(strokeMatch[1]);
      }
    }

    // Ensuite vérifier l'attribut stroke
    const stroke = currentElement.getAttribute('stroke');
    if (stroke && stroke !== 'none') {
      return normalizeColor(stroke);
    }

    // Remonter au parent
    currentElement = currentElement.parentElement;
  }

  // Si pas de stroke mais un fill, essayer le fill de l'élément original
  const fill = element.getAttribute('fill');
  if (fill && fill !== 'none') {
    return normalizeColor(fill);
  }

  // Par défaut, noir
  return 'black';
}

  /**
   * Calcule un point sur une courbe de Bézier cubique
   */
  function cubicBezierPoint(t, p0, p1, p2, p3) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;

    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
    };
  }

  /**
   * Convertit un segment de courbe de Bézier cubique en polyline
   */
  function cubicBezierToPolyline(p0, p1, p2, p3) {
    // Calcul des distances entre les points de contrôle
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const d3 = Math.hypot(p3.x - p2.x, p3.y - p2.y);

    // Distance totale du chemin de contrôle
    const totalDistance = d1 + d2 + d3;

    // Mesure de la "courbure"
    const straightDistance = Math.hypot(p3.x - p0.x, p3.y - p0.y);
    const curvatureRatio = totalDistance / straightDistance;

    // Calcul du nombre de segments
    let segments;
    if (curvatureRatio < 1.1) {
      segments = 8;
    } else if (curvatureRatio < 1.5) {
      segments = 16;
    } else if (curvatureRatio < 2) {
      segments = 32;
    } else if (curvatureRatio < 3) {
      segments = 64;
    } else {
      segments = 128;
    }

    let points = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = cubicBezierPoint(t, p0, p1, p2, p3);
      points.push(`${point.x},${point.y}`);
    }

    return points;
  }

  /**
   * Calcule un point sur une courbe de Bézier quadratique
   */
  function quadraticBezierPoint(t, p0, p1, p2) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;

    return {
      x: uu * p0.x + 2 * u * t * p1.x + tt * p2.x,
      y: uu * p0.y + 2 * u * t * p1.y + tt * p2.y
    };
  }

  /**
   * Convertit un segment de courbe de Bézier quadratique en polyline
   */
  function quadraticToPolyline(p0, p1, p2) {
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    const totalDistance = d1 + d2;
    const straightDistance = Math.hypot(p2.x - p0.x, p2.y - p0.y);
    const curvatureRatio = totalDistance / straightDistance;

    let segments;
    if (curvatureRatio < 1.1) {
      segments = 6;
    } else if (curvatureRatio < 1.3) {
      segments = 12;
    } else if (curvatureRatio < 1.7) {
      segments = 24;
    } else if (curvatureRatio < 2.2) {
      segments = 48;
    } else {
      segments = 96;
    }

    let points = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = quadraticBezierPoint(t, p0, p1, p2);
      points.push(`${point.x},${point.y}`);
    }

    return points;
  }

  /**
   * Convertit un cercle en path
   */
  function circleToPath(cx, cy, r) {
    const segments =
      r <= 10 ? 16 :
      r <= 50 ? 32 :
      r <= 100 ? 64 :
      128;
    let d = `M ${cx + r} ${cy}`;

    for (let i = 1; i <= segments; i++) {
      const theta = (i * 2 * Math.PI) / segments;
      const x = cx + r * Math.cos(theta);
      const y = cy + r * Math.sin(theta);
      d += ` L ${x} ${y}`;
    }

    d += ` L ${cx + r} ${cy}`;
    return d;
  }

  /**
   * Normalise toutes les formes SVG en paths
   * @param {string} svgContent - Contenu SVG en string
   * @returns {string} SVG normalisé avec toutes les formes converties en paths
   */
  function normalizeSvgShapes(svgContent) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgContent, 'image/svg+xml');
    const svg = doc.querySelector('svg');

    // Traiter les paths avec courbes de Bézier
    svg.querySelectorAll('path').forEach(path => {
      const d = path.getAttribute('d');
      if (d.includes('Q') || d.includes('q') || d.includes('C') || d.includes('c') || d.includes('T') || d.includes('t')) {
        const pathData = d
          .replace(/([A-Za-z])/g, ' $1 ')
          .replace(/,/g, ' ')
          .replace(/\s+/g, ' ')
          .replace(/-/g, ' -')
          .trim()
          .split(/\s+/);

        let newPath = '';
        let currentX = 0, currentY = 0;
        let firstX = 0, firstY = 0;
        let lastControlX = 0, lastControlY = 0;

        for (let i = 0; i < pathData.length;) {
          const command = pathData[i];

          switch (command.toUpperCase()) {
            case 'M':
              currentX = parseFloat(pathData[i + 1]);
              currentY = parseFloat(pathData[i + 2]);
              if (command === 'm' && i > 0) {
                currentX += parseFloat(pathData[i + 1]);
                currentY += parseFloat(pathData[i + 2]);
              }
              firstX = currentX;
              firstY = currentY;
              newPath += `M ${currentX} ${currentY} `;
              i += 3;
              break;

            case 'Q': {
              const isRelativeQ = command === 'q';
              let qx1 = parseFloat(pathData[i + 1]);
              let qy1 = parseFloat(pathData[i + 2]);
              let qx = parseFloat(pathData[i + 3]);
              let qy = parseFloat(pathData[i + 4]);

              if (isRelativeQ) {
                qx1 += currentX;
                qy1 += currentY;
                qx += currentX;
                qy += currentY;
              }

              lastControlX = qx1;
              lastControlY = qy1;

              const qPoints = quadraticToPolyline(
                {x: currentX, y: currentY},
                {x: qx1, y: qy1},
                {x: qx, y: qy}
              );

              qPoints.forEach((point, index) => {
                if (index > 0) {
                  newPath += `L ${point} `;
                }
              });

              currentX = qx;
              currentY = qy;
              i += 5;
              break;
            }

            case 'T': {
              const isRelativeT = command === 't';
              let tx = parseFloat(pathData[i + 1]);
              let ty = parseFloat(pathData[i + 2]);

              if (isRelativeT) {
                tx += currentX;
                ty += currentY;
              }

              const reflectedControlX = currentX + (currentX - lastControlX);
              const reflectedControlY = currentY + (currentY - lastControlY);

              const tPoints = quadraticToPolyline(
                {x: currentX, y: currentY},
                {x: reflectedControlX, y: reflectedControlY},
                {x: tx, y: ty}
              );

              tPoints.forEach((point, index) => {
                if (index > 0) {
                  newPath += `L ${point} `;
                }
              });

              lastControlX = reflectedControlX;
              lastControlY = reflectedControlY;

              currentX = tx;
              currentY = ty;
              i += 3;
              break;
            }

            case 'C': {
              const isRelativeC = command === 'c';
              let cx1 = parseFloat(pathData[i + 1]);
              let cy1 = parseFloat(pathData[i + 2]);
              let cx2 = parseFloat(pathData[i + 3]);
              let cy2 = parseFloat(pathData[i + 4]);
              let cx = parseFloat(pathData[i + 5]);
              let cy = parseFloat(pathData[i + 6]);

              if (isRelativeC) {
                cx1 += currentX;
                cy1 += currentY;
                cx2 += currentX;
                cy2 += currentY;
                cx += currentX;
                cy += currentY;
              }

              const cPoints = cubicBezierToPolyline(
                {x: currentX, y: currentY},
                {x: cx1, y: cy1},
                {x: cx2, y: cy2},
                {x: cx, y: cy}
              );

              cPoints.forEach((point, index) => {
                if (index > 0) {
                  newPath += `L ${point} `;
                }
              });

              currentX = cx;
              currentY = cy;
              i += 7;
              break;
            }

            case 'S': {
              const isRelativeS = command === 's';
              let sx2 = parseFloat(pathData[i + 1]);
              let sy2 = parseFloat(pathData[i + 2]);
              let sx = parseFloat(pathData[i + 3]);
              let sy = parseFloat(pathData[i + 4]);

              if (isRelativeS) {
                sx2 += currentX;
                sy2 += currentY;
                sx += currentX;
                sy += currentY;
              }

              const reflectedControlX = currentX + (currentX - lastControlX);
              const reflectedControlY = currentY + (currentY - lastControlY);

              const sPoints = cubicBezierToPolyline(
                {x: currentX, y: currentY},
                {x: reflectedControlX, y: reflectedControlY},
                {x: sx2, y: sy2},
                {x: sx, y: sy}
              );

              sPoints.forEach((point, index) => {
                if (index > 0) {
                  newPath += `L ${point} `;
                }
              });

              lastControlX = sx2;
              lastControlY = sy2;

              currentX = sx;
              currentY = sy;
              i += 5;
              break;
            }

            case 'L':
              const isRelativeL = command === 'l';
              let lx = parseFloat(pathData[i + 1]);
              let ly = parseFloat(pathData[i + 2]);

              if (isRelativeL) {
                lx += currentX;
                ly += currentY;
              }

              currentX = lx;
              currentY = ly;
              newPath += `L ${currentX} ${currentY} `;
              i += 3;
              break;

            case 'H': {
              const isRelativeH = command === 'h';
              let hx = parseFloat(pathData[i + 1]);

              if (isRelativeH) {
                hx += currentX;
              }

              currentX = hx;
              newPath += `L ${currentX} ${currentY} `;
              i += 2;
              break;
            }

            case 'V': {
              const isRelativeV = command === 'v';
              let vy = parseFloat(pathData[i + 1]);

              if (isRelativeV) {
                vy += currentY;
              }

              currentY = vy;
              newPath += `L ${currentX} ${currentY} `;
              i += 2;
              break;
            }

            case 'Z':
              newPath += `L ${firstX} ${firstY}`;
              currentX = firstX;
              currentY = firstY;
              i++;
              break;

            default:
              console.warn('Commande non gérée:', command);
              i++;
          }
        }

        path.setAttribute('d', newPath);
        path.setAttribute('data-color', getStrokeColor(path));
      }
    });

    // Convertir rect en path
    svg.querySelectorAll('rect').forEach(rect => {
      const x = parseFloat(rect.getAttribute('x') || 0);
      const y = parseFloat(rect.getAttribute('y') || 0);
      const width = parseFloat(rect.getAttribute('width'));
      const height = parseFloat(rect.getAttribute('height'));

      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute('d', `M ${x} ${y} L ${x + width} ${y} L ${x + width} ${y + height} L ${x} ${y + height} L ${x} ${y}`);
      path.setAttribute('data-color', getStrokeColor(rect));

      Array.from(rect.attributes).forEach(attr => {
        if (attr.name !== 'x' && attr.name !== 'y' &&
            attr.name !== 'width' && attr.name !== 'height') {
          path.setAttribute(attr.name, attr.value);
        }
      });

      rect.parentNode.replaceChild(path, rect);
    });

    // Convertir circle en path
    svg.querySelectorAll('circle').forEach(circle => {
      const cx = parseFloat(circle.getAttribute('cx') || 0);
      const cy = parseFloat(circle.getAttribute('cy') || 0);
      const r = parseFloat(circle.getAttribute('r'));

      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute('d', circleToPath(cx, cy, r));
      path.setAttribute('data-color', getStrokeColor(circle));

      Array.from(circle.attributes).forEach(attr => {
        if (attr.name !== 'cx' && attr.name !== 'cy' && attr.name !== 'r') {
          path.setAttribute(attr.name, attr.value);
        }
      });

      circle.parentNode.replaceChild(path, circle);
    });

    // Convertir line en path
    svg.querySelectorAll('line').forEach(line => {
      const x1 = parseFloat(line.getAttribute('x1') || 0);
      const y1 = parseFloat(line.getAttribute('y1') || 0);
      const x2 = parseFloat(line.getAttribute('x2') || 0);
      const y2 = parseFloat(line.getAttribute('y2') || 0);

      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute('d', `M ${x1} ${y1} L ${x2} ${y2}`);
      path.setAttribute('data-color', getStrokeColor(line));

      Array.from(line.attributes).forEach(attr => {
        if (!['x1', 'y1', 'x2', 'y2'].includes(attr.name)) {
          path.setAttribute(attr.name, attr.value);
        }
      });

      line.parentNode.replaceChild(path, line);
    });

    // Convertir polygon/polyline en path
    svg.querySelectorAll('polygon, polyline').forEach(poly => {
      const points = poly.getAttribute('points')
        .trim()
        .replace(/,/g, ' ')
        .split(/\s+/)
        .map(Number);

      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");

      let d = `M ${points[0]} ${points[1]}`;
      for (let i = 2; i < points.length; i += 2) {
        d += ` L ${points[i]} ${points[i + 1]}`;
      }

      if (poly.tagName.toLowerCase() === 'polygon') {
        d += ` L ${points[0]} ${points[1]}`;
      }

      path.setAttribute('d', d);
      path.setAttribute('data-color', getStrokeColor(poly));

      Array.from(poly.attributes).forEach(attr => {
        if (attr.name !== 'points') {
          path.setAttribute(attr.name, attr.value);
        }
      });

      poly.parentNode.replaceChild(path, poly);
    });

    return svg.outerHTML;
  }

// ========== gcodeGenerator.js ==========

/**
 * Transforme des coordonnées SVG en coordonnées plotter
 */
function transformCoord({ x, y, scale, drawingArea, svgViewBox, paperConfig, machineConfig }) {
  const scaledX = (x - svgViewBox.minX) * scale;
  const scaledY = (y - svgViewBox.minY) * scale;

  const paperOffsetX = -paperConfig.width / 2;
  const paperOffsetY = -paperConfig.height / 2;

  const xInPaper = paperOffsetX + paperConfig.marginLeft +
    (drawingArea.width - svgViewBox.width * scale) / 2 + scaledX;
  const yInPaper = paperOffsetY + paperConfig.marginTop +
    (drawingArea.height - svgViewBox.height * scale) / 2 + scaledY;

  const machineRatioX = machineConfig.width / PLOTTER_WIDTH;
  const machineRatioY = machineConfig.height / PLOTTER_HEIGHT;

  return {
    x: xInPaper / (machineConfig.width / machineRatioX) * PLOTTER_WIDTH,
    y: -yInPaper / (machineConfig.height / machineRatioY) * PLOTTER_HEIGHT
  };
}

/**
 * Simplifie une série de points en éliminant ceux trop proches
 */
function simplifyPoints(points, minDistance) {
  if (points.length < 2 || minDistance <= 0) return points;

  const simplified = [points[0]];

  for (let i = 1; i < points.length; i++) {
    const last = simplified[simplified.length - 1];
    const current = points[i];
    const dist = Math.hypot(current.x - last.x, current.y - last.y);

    if (dist >= minDistance) {
      simplified.push(current);
    }
  }

  if (simplified[simplified.length - 1] !== points[points.length - 1]) {
    simplified.push(points[points.length - 1]);
  }

  return simplified;
}

/**
 * Calcule le temps estimé pour exécuter un GCode
 *
 * MODIF: accepte maintenant travelSpeedMmMin ET drawSpeedMmMin
 * pour refléter la séparation des vitesses travel/draw
 */
function calculateDrawTime(gcodeContent, travelSpeedMmMin, drawSpeedMmMin, penUpDelay = 80, penDownDelay = 60) {
  // Si drawSpeedMmMin n'est pas fourni, on utilise travelSpeedMmMin (rétrocompat)
  const travelMmPerSec = travelSpeedMmMin / 60;
  const drawMmPerSec = (drawSpeedMmMin || travelSpeedMmMin) / 60;

  let travelDistance = 0;
  let drawDistance = 0;
  let lastX = 0, lastY = 0;
  let isPenDown = false;
  let penUpDownCount = 0;
  let commandCount = 0;

  const penMoveTime = (penUpDelay + penDownDelay + 60) / 1000; // secondes par cycle pen up/down
  const firmwareLat = 20 / 1000; // secondes de latence firmware par commande
  const acceleration = 800; // mm/s²

  const calculateTimeWithAcceleration = (distance, speedMmPerSec) => {
    if (distance < 1) {
      return distance / (speedMmPerSec * 0.5);
    }

    const accelerationDistance = (speedMmPerSec * speedMmPerSec) / (2 * acceleration);

    if (distance > 2 * accelerationDistance) {
      const accelerationTime = speedMmPerSec / acceleration;
      const constantSpeedTime = (distance - 2 * accelerationDistance) / speedMmPerSec;
      return 2 * accelerationTime + constantSpeedTime;
    } else {
      return 2 * Math.sqrt(distance / acceleration);
    }
  };

  const lines = gcodeContent.split('\n');
  let segments = [];

  for (const line of lines) {
    if (line.includes('M280 P0 S90')) {
      commandCount++;
      if (isPenDown) {
        isPenDown = false;
        penUpDownCount++;
      }
      continue;
    } else if (line.includes('M280 P0 S25')) {
      commandCount++;
      if (!isPenDown) {
        isPenDown = true;
        penUpDownCount++;
      }
      continue;
    }

    if (line.startsWith('G0') || line.startsWith('G1')) {
      commandCount++;
      const xMatch = line.match(/X(-?\d+\.?\d*)/);
      const yMatch = line.match(/Y(-?\d+\.?\d*)/);

      if (xMatch && yMatch) {
        const x = parseFloat(xMatch[1]);
        const y = parseFloat(yMatch[1]);

        const distance = Math.sqrt(Math.pow(x - lastX, 2) + Math.pow(y - lastY, 2));

        if (distance > 0) {
          const isTravel = line.startsWith('G0') || !isPenDown;
          segments.push({ distance, isTravel });

          if (isTravel) {
            travelDistance += distance;
          } else {
            drawDistance += distance;
          }
        }

        lastX = x;
        lastY = y;
      }
    }
  }

  let travelTime = 0;
  let drawTime = 0;

  for (const segment of segments) {
    // MODIF: vitesse différenciée travel vs draw
    const speed = segment.isTravel ? travelMmPerSec : drawMmPerSec;
    const segmentTime = calculateTimeWithAcceleration(segment.distance, speed);
    if (segment.isTravel) {
      travelTime += segmentTime;
    } else {
      drawTime += segmentTime;
    }
  }

  const penOperationTime = penUpDownCount * penMoveTime;
  const firmwareLatencyTime = commandCount * firmwareLat;

  const userPauses = gcodeContent.match(/M0/g);
  const userPauseCount = userPauses ? userPauses.length : 0;
  const userPauseTime = userPauseCount > 0 ? 30 : 0;

  const totalTimeSeconds = Math.ceil(travelTime + drawTime + penOperationTime + firmwareLatencyTime + userPauseTime);

  const hours = Math.floor(totalTimeSeconds / 3600);
  const minutes = Math.floor((totalTimeSeconds % 3600) / 60);
  const seconds = Math.floor(totalTimeSeconds % 60);

  return {
    totalTimeSeconds,
    formattedTime: `${hours > 0 ? hours + 'h ' : ''}${minutes}min ${seconds}s`,
    details: {
      travelDistance: travelDistance.toFixed(2) + ' mm',
      drawDistance: drawDistance.toFixed(2) + ' mm',
      travelTime: (travelTime / 60).toFixed(2) + ' min',
      drawTime: (drawTime / 60).toFixed(2) + ' min',
      penOperations: penUpDownCount,
      penOperationTime: (penOperationTime / 60).toFixed(2) + ' min',
      userPauses: userPauseCount
    }
  };
}

/**
 * Inverse la direction d'un path
 */
function reversePathDirection(path) {
  const d = path.getAttribute('d');
  const commands = d
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?=[ML])/);

  const points = [];
  commands.forEach(cmd => {
    const type = cmd.trim()[0];
    const coords = cmd.slice(1).trim().split(/\s+/).map(Number);

    for (let i = 0; i < coords.length; i += 2) {
      if (i + 1 < coords.length) {
        points.push({ x: coords[i], y: coords[i + 1] });
      }
    }
  });

  points.reverse();

  let newD = '';
  if (points.length > 0) {
    newD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      newD += ` L ${points[i].x} ${points[i].y}`;
    }
  }

  const newPath = path.cloneNode(true);
  newPath.setAttribute('d', newD);

  return newPath;
}

/**
 * Optimise l'ordre des paths pour minimiser les déplacements
 */
function optimizePathOrder(paths, scale, drawingArea, svgViewBox, paperConfig, machineConfig) {
  if (paths.length <= 1) return paths;

  const getFirstPoint = (path) => {
    const d = path.getAttribute('d');
    const match = d.match(/M\s*(-?\d+\.?\d*)\s+(-?\d+\.?\d*)/);
    if (match) {
      return transformCoord({
        x: parseFloat(match[1]),
        y: parseFloat(match[2]),
        scale,
        drawingArea,
        svgViewBox,
        paperConfig,
        machineConfig
      });
    }
    return { x: 0, y: 0 };
  };

  const getLastPoint = (path) => {
    const d = path.getAttribute('d');
    const coords = d
      .replace(/,/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(/(?=[ML])/);

    const lastCmd = coords[coords.length - 1];
    const numbers = lastCmd.slice(1).trim().split(/\s+/).map(Number);

    if (numbers.length >= 2) {
      const x = numbers[numbers.length - 2];
      const y = numbers[numbers.length - 1];
      return transformCoord({
        x,
        y,
        scale,
        drawingArea,
        svgViewBox,
        paperConfig,
        machineConfig
      });
    }
    return { x: 0, y: 0 };
  };

  const distance = (p1, p2) => {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
  };

  const pathsWithPoints = paths.map(path => ({
    path,
    start: getFirstPoint(path),
    end: getLastPoint(path)
  }));

  const optimized = [];
  const remaining = [...pathsWithPoints];

  let currentPos = { x: 0, y: 0 };

  while (remaining.length > 0) {
    let minDist = Infinity;
    let minIndex = 0;
    let shouldReverse = false;

    for (let i = 0; i < remaining.length; i++) {
      const pathInfo = remaining[i];

      const distToStart = distance(currentPos, pathInfo.start);
      if (distToStart < minDist) {
        minDist = distToStart;
        minIndex = i;
        shouldReverse = false;
      }

      const distToEnd = distance(currentPos, pathInfo.end);
      if (distToEnd < minDist) {
        minDist = distToEnd;
        minIndex = i;
        shouldReverse = true;
      }
    }

    const chosen = remaining.splice(minIndex, 1)[0];

    if (shouldReverse) {
      const reversedPath = reversePathDirection(chosen.path);
      optimized.push(reversedPath);
      currentPos = chosen.start;
    } else {
      optimized.push(chosen.path);
      currentPos = chosen.end;
    }
  }

  return optimized;
}

/**
 * Génère le GCode à partir d'un SVG
 *
 * speedSettings attend maintenant :
 *   - travelSpeed : vitesse de déplacement stylo levé (mm/s)
 *   - drawSpeed   : vitesse de tracé stylo baissé (mm/s)
 *   - penUpDelay   : délai après levée stylo en ms (défaut: 80)
 *   - penDownDelay : délai après descente stylo en ms (défaut: 60)
 *   - penSkipDistance : distance max (en unités plotter) pour ne pas lever le stylo
 *                       entre deux paths proches (défaut: 0 = désactivé)
 */
function generateGcode(svgContent, paperConfig, svgViewBox, machineConfig, optimizePaths, pointJoiningRadius, speedSettings) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgContent, 'image/svg+xml');

  const drawingArea = {
    width: paperConfig.width - paperConfig.marginLeft - paperConfig.marginRight,
    height: paperConfig.height - paperConfig.marginTop - paperConfig.marginBottom
  };

  const scale = Math.min(
    drawingArea.width / svgViewBox.width,
    drawingArea.height / svgViewBox.height
  );

  // Regrouper les paths par couleur
  const pathsByColor = {};
  doc.querySelectorAll('path').forEach(path => {
    const color = getStrokeColor(path);

    if (!pathsByColor[color]) {
      pathsByColor[color] = [];
    }
    pathsByColor[color].push(path);
  });

  const gcodeByColor = {};
  const timeEstimationByColor = {};

  // =============================================
  // OPTIM 1 : Vitesses séparées travel vs draw
  // =============================================
  const travelSpeed = speedSettings.travelSpeed * 60;
  const drawSpeed   = speedSettings.travelSpeed * 60;

  // =============================================
  // OPTIM 2 : Délais servo réduits et configurables
  // =============================================
  const penUpDelay   = speedSettings.penUpDelay   ?? 80;   // ms (était 250)
  const penDownDelay = speedSettings.penDownDelay ?? 60;   // ms (était 100)

  // =============================================
  // OPTIM 3 : Seuil pour sauter le pen up/down entre paths proches
  // =============================================
  const penSkipDistance = speedSettings.penSkipDistance ?? 0;  // 0 = désactivé

  Object.entries(pathsByColor).forEach(([color, paths]) => {
    let gcode = [];

    // En-tête
    gcode.push(`;Generated with Plotter-slicer`);
    gcode.push(";FLAVOR:Marlin-polargraph");
    gcode.push(`;MINX:${PLOTTER_MIN_X}`);
    gcode.push(`;MINY:${PLOTTER_MIN_Y}`);
    gcode.push(`;MAXX:${PLOTTER_MAX_X}`);
    gcode.push(`;MAXY:${PLOTTER_MAX_Y}`);
    gcode.push(`; ${new Date().toLocaleString('fr-FR')}`);
    gcode.push(`;Travel speed: ${travelSpeed} mm/min`);
    gcode.push(`;Draw speed: ${drawSpeed} mm/min`);
    gcode.push(`;Pen up delay: ${penUpDelay} ms`);
    gcode.push(`;Pen down delay: ${penDownDelay} ms`);
    gcode.push(`;Pen skip distance: ${penSkipDistance}`);
    gcode.push(";Start of user gcode");
    gcode.push("");
    gcode.push(";End of user gcode");
    // continuous-sketch v6 : stylo posé à la main au home, pas de homing
    gcode.push(`G92 X${HOME_X} Y${HOME_Y}`);
    gcode.push(`M280 P0 S90 T${penUpDelay}`);
    // continuous-sketch v6 : pas de pause M0, le tracé part directement

    let isPenDown = false;
    let lastTransformedPoint = null; // Pour calculer la distance entre paths

    const orderedPaths = optimizePaths
      ? optimizePathOrder(paths, scale, drawingArea, svgViewBox, paperConfig, machineConfig)
      : paths;

    orderedPaths.forEach(path => {
      const pathData = path.getAttribute('d')
        .replace(/,/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(/(?=[ML])/);

      let currentSegment = [];
      let currentType = null;

      const processCurrentSegment = () => {
        if (currentSegment.length === 0) return;

        let simplifiedPoints = currentSegment;

        if (pointJoiningRadius > 0 && currentSegment.length > 2) {
          simplifiedPoints = simplifyPoints(currentSegment, pointJoiningRadius);
        }

        simplifiedPoints.forEach((point, i) => {
          const transformedPoint = transformCoord({
            x: point.x,
            y: point.y,
            scale,
            drawingArea,
            svgViewBox,
            paperConfig,
            machineConfig
          });

          if (i === 0 && currentType === 'M') {
            // =============================================
            // OPTIM 3 : Vérifier si on peut éviter de lever le stylo
            // =============================================
            if (isPenDown && penSkipDistance > 0 && lastTransformedPoint) {
              const dist = Math.hypot(
                transformedPoint.x - lastTransformedPoint.x,
                transformedPoint.y - lastTransformedPoint.y
              );

              if (dist <= penSkipDistance) {
                // Le prochain path est assez proche : on trace directement
                // sans lever/baisser le stylo (G1 au lieu de G0)
                gcode.push(`G1 X${transformedPoint.x.toFixed(3)} Y${transformedPoint.y.toFixed(3)} F${drawSpeed}`);
                lastTransformedPoint = transformedPoint;
                return;
              }
            }

            // Comportement normal : lever, déplacer, baisser
            if (isPenDown) {
              gcode.push(`M280 P0 S90 T${penUpDelay}`);
              isPenDown = false;
            }
            // OPTIM 1 : G0 utilise travelSpeed (rapide, stylo levé)
            gcode.push(`G0 X${transformedPoint.x.toFixed(3)} Y${transformedPoint.y.toFixed(3)} F${travelSpeed}`);
          } else {
            if (!isPenDown) {
              gcode.push(`M280 P0 S25 T${penDownDelay}`);
              isPenDown = true;
            }
            // OPTIM 1 : G1 utilise drawSpeed (précis, stylo baissé)
            gcode.push(`G1 X${transformedPoint.x.toFixed(3)} Y${transformedPoint.y.toFixed(3)} F${drawSpeed}`);
          }

          lastTransformedPoint = transformedPoint;
        });
      };

      pathData.forEach(cmd => {
        const type = cmd.trim()[0];
        const coords = cmd.slice(1).trim().split(/\s+/).map(Number);

        if (type === 'M') {
          processCurrentSegment();
          currentSegment = [{ x: coords[0], y: coords[1] }];
          currentType = 'M';
        } else if (type === 'L') {
          for (let i = 0; i < coords.length; i += 2) {
            if (i + 1 < coords.length) {
              currentSegment.push({ x: coords[i], y: coords[i + 1] });
            }
          }
        }
      });

      processCurrentSegment();
    });

    if (isPenDown) {
      gcode.push(`M280 P0 S90 T${penUpDelay}`);
    }
    // continuous-sketch v6 : pas de retour au centre (G0 X0 Y0), le stylo reste où il est
    gcode.push("M84");
    gcode.push(";End of Gcode");

    gcodeByColor[color] = gcode.join('\n');

    // MODIF: passer les deux vitesses à calculateDrawTime
    timeEstimationByColor[color] = calculateDrawTime(
      gcodeByColor[color],
      travelSpeed,
      drawSpeed,
      penUpDelay,
      penDownDelay
    );
  });

  return {
    gcodeByColor,
    timeEstimationByColor
  };
}

// ========== Réglages du slicer (PlotterApp.js, valeurs par défaut) ==========
const SLICER_DEFAULTS = {
  machineConfig: DEFAULT_MACHINE_CONFIG,
  speedSettings: { travelSpeed: 150 },
  pointJoiningRadius: 0.5,
  optimizePaths: true
};

// Même chemin que le slicer : loadSvgContent (normalisation + viewBox) puis generateGcode.
// Papier = page du SVG, marges 0.
function svgToGcode(svgText){
  const normalizedSvg = normalizeSvgShapes(svgText);
  const svgElement = new DOMParser().parseFromString(normalizedSvg, 'image/svg+xml').querySelector('svg');
  const [vbX, vbY, vbWidth, vbHeight] = svgElement.getAttribute('viewBox').split(' ').map(Number);
  const svgViewBox = { width: Math.max(1, vbWidth), height: Math.max(1, vbHeight), minX: vbX, minY: vbY };
  const paperConfig = { width: vbWidth, height: vbHeight, marginTop: 0, marginRight: 0, marginBottom: 0, marginLeft: 0 };
  const S = SLICER_DEFAULTS;
  return generateGcode(normalizedSvg, paperConfig, svgViewBox, S.machineConfig, S.optimizePaths, S.pointJoiningRadius, S.speedSettings);
}

window.PlotterGcode = { svgToGcode, generateGcode, normalizeSvgShapes };
})();
