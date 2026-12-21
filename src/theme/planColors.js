// Glasshouse. All text sits on opaque surfaces, including photographic panels.
export const Colors = Object.freeze({
  nightshade: '#FFAB94', cucurbit: '#C7DE83', carrotFamily: '#FFC484',
  legume: '#8CDFBB', amaranth: '#FFB3DA', aster: '#DEED90',
  grid: 'rgba(173,222,207,0.16)', gridInk: 'rgba(173,222,207,{a})',
  selectionWash: 'rgba(128,229,190,0.15)', shadow: 'rgba(0,12,10,0.35)',
  transparent: 'rgba(0,0,0,0)', scrim: 'rgba(3,17,14,0.78)',
  canvas: '#0A211D', surface: '#12342F', inset: '#1C433B', selectedBg: '#285147',
  photoWell: '#FFFFFF', borderDecorative: '#30554D', borderControl: '#86AB9F',
  textPrimary: '#F7F5E5', textSecondary: '#C3D8CD', textMuted: '#C3D8CD',
  textInverse: '#0A211D', primaryGreen: '#C9EC85', primaryHover: '#BBF6D3',
  primaryPressed: '#79D5A8', deepForest: '#061C19', focus: '#FFD38B',
  accentBg: '#FFD38B', accentText: '#FFCA89', accentSoft: '#453626',
  sun: '#FFD38B', disabledBg: '#203C36', disabledText: '#B0C5BD',
  successText: '#9DEDC0', successBg: '#164237',
  warningText: '#FFDB95', warningBg: '#44351F',
  dangerText: '#FFB4AE', dangerBg: '#4B2B30',
  infoText: '#A7DBFF', infoBg: '#1B394B',
  indoors: '#8CDFBB', direct: '#99DCED', buy: '#D9C4FF',
  transplant: '#DEED90', harvest: '#FFD38B', growth: '#75B79F',
  hudSurface: '#0A211D', hudRaised: '#12342F', hudInk: '#F7F5E5',
  hudMuted: '#C3D8CD', hudBorder: '#86AB9F', hudFocus: '#FFD38B',
  hudActive: '#C9EC85', hudDanger: '#FFB4AE', hudCasing: '#061C19'
})
const rows = []
function approve(foregrounds, backgrounds, minRatio = 4.5) {
  for (const a of foregrounds.split(' ')) for (const b of backgrounds.split(' ')) {
    rows.push({ name: a + ' on ' + b, fg: Colors[a], bg: Colors[b], minRatio })
  }
}
const panels = 'canvas surface inset selectedBg deepForest accentSoft successBg warningBg dangerBg infoBg disabledBg'
const signals = 'nightshade cucurbit carrotFamily legume amaranth aster primaryGreen accentText dangerText indoors direct buy transplant harvest infoText warningText successText sun'
approve('textPrimary textSecondary textMuted disabledText ' + signals, panels)
approve('textInverse', signals + ' primaryHover primaryPressed accentBg photoWell hudActive hudFocus')
approve('borderControl focus', panels, 3)
approve('growth', 'canvas inset surface deepForest', 3)
approve('hudInk hudMuted hudFocus hudActive hudDanger','hudSurface hudRaised hudCasing')
approve('hudBorder','hudSurface hudRaised hudCasing',3)
export const APPROVED_CONTRAST_PAIRS = Object.freeze(rows)
