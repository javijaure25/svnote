// Snippets de serie (en castellano). El menú «/» los junta con los del usuario.
export const SYSTEM_SNIPPETS = [
  {
    id: 'sys-workup',
    name: 'Tratamiento acuoso',
    text: 'La mezcla de reacción se diluyó con AcOEt (xx mL) y se lavó con NH₄Cl sat. (3 × xx mL), NaHCO₃ sat. (3 × xx mL) y salmuera (xx mL). La fase orgánica se secó sobre Na₂SO₄, se filtró y se concentró a presión reducida.',
  },
  {
    id: 'sys-column',
    name: 'Cromatografía en columna',
    text: 'El crudo se purificó por cromatografía en columna (SiO₂, [eluyente]) obteniéndose [producto] como [aspecto] (xx mg, xx %).',
  },
  {
    id: 'sys-general',
    name: 'Procedimiento general',
    text: 'A una disolución de [reactivo] (xx mg, xx mmol, 1,0 equiv.) en [disolvente] (xx mL) a [temperatura] se añadió [reactivo 2] (xx mg, xx mmol, x,x equiv.). La mezcla se agitó a [temperatura] durante [tiempo]. La reacción se detuvo con [agente] y se trató como se describe arriba.',
  },
  {
    id: 'sys-recryst',
    name: 'Recristalización',
    text: 'El sólido se disolvió en [disolvente] caliente (xx mL) y la disolución se dejó enfriar lentamente hasta temperatura ambiente y después a −20 °C. Los cristales se recogieron por filtración, se lavaron con [disolvente] frío y se secaron a vacío, obteniéndose [producto] (xx mg, xx %).',
  },
  {
    id: 'sys-filtration',
    name: 'Filtración',
    text: 'El precipitado se recogió por filtración en placa filtrante, se lavó con [disolvente] (3 × xx mL) y se secó a vacío a [temperatura] durante [tiempo], obteniéndose [producto] como [aspecto] (xx mg, xx %).',
  },
]

/** Lista para el menú «/»: primero los del usuario, luego los de serie. */
export function mergeSnippets(userSnippets = []) {
  return [
    ...userSnippets.map(s => ({ ...s, kind: 'user' })),
    ...SYSTEM_SNIPPETS.map(s => ({ ...s, kind: 'system' })),
  ]
}

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function filterSnippets(list, query) {
  const q = norm(query)
  return q ? list.filter(s => norm(s.name).includes(q) || norm(s.text).includes(q)) : list
}
