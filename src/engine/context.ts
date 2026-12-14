// The drawing surface a scene receives. A structural subset of the Canvas 2D
// API: a real CanvasRenderingContext2D or OffscreenCanvasRenderingContext2D
// satisfies it, and tests can pass a recording fake. Add members here when a
// scene needs them.

type Ctx = CanvasRenderingContext2D;

export type DrawContext = Pick<
  Ctx,
  // state
  | 'save'
  | 'restore'
  // transforms
  | 'translate'
  | 'rotate'
  | 'scale'
  | 'setTransform'
  | 'resetTransform'
  // rectangles and paths
  | 'clearRect'
  | 'fillRect'
  | 'strokeRect'
  | 'beginPath'
  | 'closePath'
  | 'moveTo'
  | 'lineTo'
  | 'arc'
  | 'arcTo'
  | 'quadraticCurveTo'
  | 'bezierCurveTo'
  | 'rect'
  | 'roundRect'
  | 'fill'
  | 'stroke'
  | 'clip'
  // text
  | 'fillText'
  | 'strokeText'
  | 'measureText'
  // images and gradients
  | 'drawImage'
  | 'createLinearGradient'
  | 'createRadialGradient'
  // style properties
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'setLineDash'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'globalAlpha'
  | 'globalCompositeOperation'
  | 'filter'
  | 'shadowColor'
  | 'shadowBlur'
  | 'shadowOffsetX'
  | 'shadowOffsetY'
  | 'imageSmoothingEnabled'
>;
