// AcreLogic 2026 • approved combinations, sRGB, opaque surfaces only
export const Colors = Object.freeze({
  grid: 'rgba(21,44,38,0.12)', gridInk: 'rgba(21,44,38,{a})',
  selectionWash: 'rgba(36,90,196,0.10)', shadow: 'rgba(21,44,38,0.18)',
  transparent: 'rgba(0,0,0,0)',
  scrim: 'rgba(21,44,38,0.30)',
  canvas: '#F5F7F5', surface: '#FFFFFF', inset: '#EDF1EE', selectedBg: '#DEF2EA',
  photoWell: '#FFFFFF', borderDecorative: '#D9E1DD', borderControl: '#74827C',
  textPrimary: '#152C26', textSecondary: '#40564F', textMuted: '#50635D',
  textInverse: '#FFFFFF', primaryGreen: '#00654F', primaryHover: '#005541',
  primaryPressed: '#004333', deepForest: '#103C32', focus: '#245AC4',
  accentBg: '#944312', accentText: '#853A0F', accentSoft: '#FFF0DF',
  sun: '#F2B448', disabledBg: '#E7ECE9', disabledText: '#51645E',
  successText: '#126245', successBg: '#E0F4E9',
  warningText: '#774706', warningBg: '#FFF3D6',
  dangerText: '#A02737', dangerBg: '#FCEAEC',
  infoText: '#24588C', infoBg: '#E7F1FF',
  indoors: '#00654F', direct: '#235D9C', buy: '#674697',
  transplant: '#765309', harvest: '#A04426', growth: '#B8DCCC',
  hudSurface: '#142924', hudRaised: '#253E37', hudInk: '#FAFFFC',
  hudMuted: '#C3D6CE', hudBorder: '#91ABA2', hudFocus: '#FFD274',
  hudActive: '#A7F1CB', hudDanger: '#FFB9BF', hudCasing: '#0C211D'
})
const rows = []
function approve(foregrounds, backgrounds, minRatio = 4.5) {
  for (const a of foregrounds.split(' ')) for (const b of backgrounds.split(' ')) {
    rows.push({ name: a + ' on ' + b, fg: Colors[a], bg: Colors[b], minRatio })
  }
}
const light = 'canvas surface inset selectedBg photoWell'
const tint = 'accentSoft successBg warningBg dangerBg infoBg disabledBg'
const solid = 'primaryGreen primaryHover primaryPressed deepForest accentBg dangerText'
approve('textPrimary textSecondary textMuted primaryGreen accentText dangerText indoors direct buy transplant harvest infoText warningText successText', light)
approve('textPrimary textSecondary textMuted', tint)
approve('textInverse', solid)
approve('disabledText','disabledBg')
for (const tone of ['success','warning','danger','info']) approve(tone+'Text',tone+'Bg')
approve('accentText','accentSoft')
approve('textPrimary','sun growth hudActive hudFocus')
approve('borderControl focus',light + ' ' + tint,3)
approve('indoors harvest transplant','growth',3)
approve('sun','deepForest primaryGreen',3)
approve('hudInk hudMuted hudFocus hudActive hudDanger','hudSurface hudRaised hudCasing')
approve('hudBorder','hudSurface hudRaised',3)
export const APPROVED_CONTRAST_PAIRS = Object.freeze(rows)
