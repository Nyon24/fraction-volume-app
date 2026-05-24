const inputs = {
  width: { num: document.querySelector("#wNum"), den: document.querySelector("#wDen"), label: "よこ" },
  depth: { num: document.querySelector("#dNum"), den: document.querySelector("#dDen"), label: "たて" },
  height: { num: document.querySelector("#hNum"), den: document.querySelector("#hDen"), label: "高さ" },
};

const scene = document.querySelector("#scene");
const svg = document.querySelector("#volumeSvg");
const layer = document.querySelector("#volumeLayer");
const cards = [...document.querySelectorAll(".fraction-card")];
const answerText = document.querySelector("#answerText");
const focusText = document.querySelector("#focusText");
const productText = document.querySelector("#productText");
const resetView = document.querySelector("#resetView");

const colors = {
  width: "#f6b6bc",
  depth: "#a8d8c8",
  height: "#b9c8f4",
  answer: "#f7d98a",
};

const initialRotation = { yaw: -34, pitch: -24 };
let rotation = { ...initialRotation };
let activeTarget = "width";
let dragState = null;

function clampInput(input) {
  const value = Number.parseInt(input.value, 10);
  if (Number.isNaN(value)) return 1;
  return Math.min(100, Math.max(1, value));
}

function gcd(a, b) {
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return Math.abs(a);
}

function fractionText(num, den, reduce = false) {
  if (!reduce) return `${num}/${den}`;
  const divisor = gcd(num, den);
  const reducedNum = num / divisor;
  const reducedDen = den / divisor;
  return reducedDen === 1 ? `${reducedNum}` : `${reducedNum}/${reducedDen}`;
}

function readFractions() {
  return Object.fromEntries(
    Object.entries(inputs).map(([key, pair]) => {
      pair.num.value = clampInput(pair.num);
      pair.den.value = clampInput(pair.den);
      return [
        key,
        {
          num: Number(pair.num.value),
          den: Number(pair.den.value),
          value: Number(pair.num.value) / Number(pair.den.value),
        },
      ];
    }),
  );
}

function shade(hex, amount) {
  const value = hex.replace("#", "");
  const parts = [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16));
  const shaded = parts.map((part) => Math.max(0, Math.min(255, Math.round(part + amount))));
  return `rgb(${shaded.join(", ")})`;
}

function updateActive(target) {
  activeTarget = target;
  cards.forEach((card) => card.classList.toggle("active", card.dataset.target === target));
  updateText();
  drawDiagram();
}

function updateText() {
  const fractions = readFractions();
  const labels = {
    width: `よこは、1の長さのうち ${fractionText(fractions.width.num, fractions.width.den)} を使っています。`,
    depth: `たては、1の長さのうち ${fractionText(fractions.depth.num, fractions.depth.den)} を使っています。`,
    height: `高さは、1の長さのうち ${fractionText(fractions.height.num, fractions.height.den)} を使っています。`,
    answer: "重なりは、3つの長さが同時に重なった体積です。",
  };
  focusText.textContent = labels[activeTarget];
}

function updateDiagram() {
  const fractions = readFractions();
  const productNum = fractions.width.num * fractions.depth.num * fractions.height.num;
  const productDen = fractions.width.den * fractions.depth.den * fractions.height.den;
  const answer = fractionText(productNum, productDen, true);

  answerText.textContent = answer;
  productText.textContent =
    `${fractionText(fractions.width.num, fractions.width.den)} × ` +
    `${fractionText(fractions.depth.num, fractions.depth.den)} × ` +
    `${fractionText(fractions.height.num, fractions.height.den)} = ${answer}`;

  updateText();
  drawDiagram();
}

function projectPoint(point, scale, center, modelCenter) {
  const yaw = (rotation.yaw * Math.PI) / 180;
  const pitch = (rotation.pitch * Math.PI) / 180;
  const x = point.x - modelCenter.x;
  const y = point.y - modelCenter.y;
  const z = point.z - modelCenter.z;
  const x1 = x * Math.cos(yaw) - y * Math.sin(yaw);
  const y1 = x * Math.sin(yaw) + y * Math.cos(yaw);
  const z1 = z;
  const y2 = y1 * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + z1 * Math.cos(pitch);
  return {
    x: center.x + x1 * scale,
    y: center.y + (y2 * 0.34 - z2) * scale,
    depth: y2,
  };
}

function cuboidFaces(size) {
  const { x, y, z } = size;
  const vertices = {
    o: { x: 0, y: 0, z: 0 },
    x: { x, y: 0, z: 0 },
    y: { x: 0, y, z: 0 },
    xy: { x, y, z: 0 },
    z: { x: 0, y: 0, z },
    xz: { x, y: 0, z },
    yz: { x: 0, y, z },
    xyz: { x, y, z },
  };

  return [
    { name: "bottom", points: [vertices.o, vertices.x, vertices.xy, vertices.y], shade: -8 },
    { name: "back", points: [vertices.y, vertices.xy, vertices.xyz, vertices.yz], shade: 8 },
    { name: "left", points: [vertices.o, vertices.y, vertices.yz, vertices.z], shade: -4 },
    { name: "right", points: [vertices.x, vertices.xy, vertices.xyz, vertices.xz], shade: -12 },
    { name: "front", points: [vertices.o, vertices.x, vertices.xz, vertices.z], shade: 14 },
    { name: "top", points: [vertices.z, vertices.xz, vertices.xyz, vertices.yz], shade: 22 },
  ];
}

function polygon(points) {
  return points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
}

function addPolygon(parent, points, className, fill, opacity = 1) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  element.setAttribute("points", polygon(points));
  element.setAttribute("class", className);
  element.setAttribute("fill", fill);
  element.setAttribute("opacity", opacity);
  parent.appendChild(element);
}

function addLine(parent, start, end, className, color, opacity = 1) {
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", start.x);
  line.setAttribute("y1", start.y);
  line.setAttribute("x2", end.x);
  line.setAttribute("y2", end.y);
  line.setAttribute("class", className);
  line.setAttribute("stroke", color);
  line.setAttribute("opacity", opacity);
  parent.appendChild(line);
}

function addText(parent, position, text, className, anchor = "middle") {
  const element = document.createElementNS("http://www.w3.org/2000/svg", "text");
  element.setAttribute("x", position.x);
  element.setAttribute("y", position.y);
  element.setAttribute("class", className);
  element.setAttribute("text-anchor", anchor);
  element.textContent = text;
  parent.appendChild(element);
}

function drawCuboid(parent, size, color, opacity, scale, center, modelCenter, isActive) {
  const faces = cuboidFaces(size)
    .map((face) => {
      const projected = face.points.map((point) => projectPoint(point, scale, center, modelCenter));
      const averageDepth = projected.reduce((sum, point) => sum + point.depth, 0) / projected.length;
      return { ...face, projected, averageDepth };
    })
    .sort((a, b) => a.averageDepth - b.averageDepth);

  faces.forEach((face) => {
    addPolygon(
      parent,
      face.projected,
      `cube-face${isActive ? " active" : ""}`,
      shade(color, face.shade),
      opacity,
    );
  });
}

function drawUnitFrame(parent, unit, scale, center, modelCenter) {
  cuboidFaces({ x: unit, y: unit, z: unit }).forEach((face) => {
    const projected = face.points.map((point) => projectPoint(point, scale, center, modelCenter));
    addPolygon(parent, projected, "unit-edge", "rgba(255,255,255,0.02)", 1);
  });
}

function drawFractionLabel(parent, start, end, label, scale, center, modelCenter, isActive, labelShift) {
  const projectedStart = projectPoint(start, scale, center, modelCenter);
  const projectedEnd = projectPoint(end, scale, center, modelCenter);
  addText(
    parent,
    {
      x: (projectedStart.x + projectedEnd.x) / 2 + labelShift.x,
      y: (projectedStart.y + projectedEnd.y) / 2 + labelShift.y,
    },
    label,
    `fraction-label${isActive ? " active-label" : ""}`,
  );
}

function drawProjectedLine(parent, start, end, className, color, opacity, scale, center, modelCenter) {
  addLine(
    parent,
    projectPoint(start, scale, center, modelCenter),
    projectPoint(end, scale, center, modelCenter),
    className,
    color,
    opacity,
  );
}

function drawDivisionLines(parent, fractions, scale, center, modelCenter) {
  const settings = [
    {
      key: "width",
      den: fractions.width.den,
      color: colors.width,
      lines: (v) => [
        [{ x: v, y: 0, z: 0 }, { x: v, y: 1, z: 0 }],
        [{ x: v, y: 0, z: 1 }, { x: v, y: 1, z: 1 }],
        [{ x: v, y: 0, z: 0 }, { x: v, y: 0, z: 1 }],
        [{ x: v, y: 1, z: 0 }, { x: v, y: 1, z: 1 }],
      ],
    },
    {
      key: "depth",
      den: fractions.depth.den,
      color: colors.depth,
      lines: (v) => [
        [{ x: 0, y: v, z: 0 }, { x: 1, y: v, z: 0 }],
        [{ x: 0, y: v, z: 1 }, { x: 1, y: v, z: 1 }],
        [{ x: 0, y: v, z: 0 }, { x: 0, y: v, z: 1 }],
        [{ x: 1, y: v, z: 0 }, { x: 1, y: v, z: 1 }],
      ],
    },
    {
      key: "height",
      den: fractions.height.den,
      color: colors.height,
      lines: (v) => [
        [{ x: 0, y: 0, z: v }, { x: 1, y: 0, z: v }],
        [{ x: 0, y: 1, z: v }, { x: 1, y: 1, z: v }],
        [{ x: 0, y: 0, z: v }, { x: 0, y: 1, z: v }],
        [{ x: 1, y: 0, z: v }, { x: 1, y: 1, z: v }],
      ],
    },
  ];

  settings.forEach((setting) => {
    const isActive = activeTarget === setting.key;
    const opacity = isActive ? 0.52 : 0.16;
    const className = `division-line${isActive ? " active" : ""}`;
    for (let i = 1; i < setting.den; i += 1) {
      const v = i / setting.den;
      setting.lines(v).forEach(([start, end]) => {
        drawProjectedLine(parent, start, end, className, setting.color, opacity, scale, center, modelCenter);
      });
    }
  });
}

function drawCutPlane(parent, target, fractions, scale, center, modelCenter) {
  const w = fractions.width.value;
  const d = fractions.depth.value;
  const h = fractions.height.value;
  const planes = {
    width: {
      color: colors.width,
      points: [
        { x: w, y: 0, z: 0 },
        { x: w, y: 1, z: 0 },
        { x: w, y: 1, z: 1 },
        { x: w, y: 0, z: 1 },
      ],
    },
    depth: {
      color: colors.depth,
      points: [
        { x: 0, y: d, z: 0 },
        { x: 1, y: d, z: 0 },
        { x: 1, y: d, z: 1 },
        { x: 0, y: d, z: 1 },
      ],
    },
    height: {
      color: colors.height,
      points: [
        { x: 0, y: 0, z: h },
        { x: 1, y: 0, z: h },
        { x: 1, y: 1, z: h },
        { x: 0, y: 1, z: h },
      ],
    },
  };

  if (!planes[target]) return;
  const plane = planes[target];
  addPolygon(
    parent,
    plane.points.map((point) => projectPoint(point, scale, center, modelCenter)),
    "cut-face",
    shade(plane.color, 20),
    0.42,
  );
}

function drawDiagram() {
  const fractions = readFractions();
  const container = scene.getBoundingClientRect();
  const width = Math.max(320, container.width);
  const height = Math.max(360, container.height);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  layer.replaceChildren();

  const unit = 1;
  const maxValue = Math.max(unit, fractions.width.value, fractions.depth.value, fractions.height.value);
  const scale = Math.min(width * 0.3, height * 0.39) / maxValue;
  const center = { x: width * 0.52, y: height * 0.54 };
  const modelCenter = { x: unit / 2, y: unit / 2, z: unit / 2 };

  if (activeTarget !== "answer") {
    drawCutPlane(layer, activeTarget, fractions, scale, center, modelCenter);
  }
  drawDivisionLines(layer, fractions, scale, center, modelCenter);
  drawCuboid(
    layer,
    { x: fractions.width.value, y: fractions.depth.value, z: fractions.height.value },
    colors.answer,
    activeTarget === "answer" ? 0.92 : 0.52,
    scale,
    center,
    modelCenter,
    activeTarget === "answer",
  );
  drawUnitFrame(layer, unit, scale, center, modelCenter);

  drawFractionLabel(
    layer,
    { x: 0, y: -0.32, z: 0 },
    { x: fractions.width.value, y: -0.32, z: 0 },
    fractionText(fractions.width.num, fractions.width.den),
    scale,
    center,
    modelCenter,
    activeTarget === "width",
    { x: 0, y: -14 },
  );
  drawFractionLabel(
    layer,
    { x: 1.32, y: 0, z: 0 },
    { x: 1.32, y: fractions.depth.value, z: 0 },
    fractionText(fractions.depth.num, fractions.depth.den),
    scale,
    center,
    modelCenter,
    activeTarget === "depth",
    { x: 22, y: 12 },
  );
  drawFractionLabel(
    layer,
    { x: -0.32, y: -0.04, z: 0 },
    { x: -0.32, y: -0.04, z: fractions.height.value },
    fractionText(fractions.height.num, fractions.height.den),
    scale,
    center,
    modelCenter,
    activeTarget === "height",
    { x: -24, y: 0 },
  );
}

Object.values(inputs).forEach(({ num, den }) => {
  [num, den].forEach((input) => {
    input.addEventListener("input", updateDiagram);
    input.addEventListener("blur", updateDiagram);
  });
});

cards.forEach((card) => {
  card.addEventListener("click", () => updateActive(card.dataset.target));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      updateActive(card.dataset.target);
    }
  });
});

scene.addEventListener("pointerdown", (event) => {
  scene.setPointerCapture(event.pointerId);
  scene.classList.add("dragging");
  dragState = {
    startX: event.clientX,
    startY: event.clientY,
    startRotation: { ...rotation },
  };
});

scene.addEventListener("pointermove", (event) => {
  if (!dragState) return;
  rotation.yaw = dragState.startRotation.yaw + (event.clientX - dragState.startX) * 0.45;
  rotation.pitch = Math.max(
    -72,
    Math.min(42, dragState.startRotation.pitch - (event.clientY - dragState.startY) * 0.35),
  );
  drawDiagram();
});

scene.addEventListener("pointerup", () => {
  scene.classList.remove("dragging");
  dragState = null;
});

scene.addEventListener("pointercancel", () => {
  scene.classList.remove("dragging");
  dragState = null;
});

resetView.addEventListener("click", () => {
  rotation = { ...initialRotation };
  drawDiagram();
});

window.addEventListener("resize", drawDiagram);

updateDiagram();
updateActive("width");
