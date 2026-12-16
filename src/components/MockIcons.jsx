// Iconos copiados de la maqueta de diseño: trazo 1,75,
// sin relleno, puntas redondeadas (clase .i en styles/sidebar.css y topbar.css).
const Svg = ({ size = 16, children }) => (
  <svg className="i" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
)

export const IconPlus = ({ size }) => <Svg size={size}><path d="M12 5v14M5 12h14" /></Svg>
export const IconFolder = ({ size }) => <Svg size={size}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></Svg>
export const IconFolderPlus = ({ size }) => <Svg size={size}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /><path d="M12 10.5v5M9.5 13h5" /></Svg>
export const IconHome = ({ size }) => <Svg size={size}><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /></Svg>
export const IconHexSearch = ({ size }) => <Svg size={size}><path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z" /><circle cx="12" cy="12" r="3" /></Svg>
export const IconBox = ({ size }) => <Svg size={size}><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></Svg>
export const IconSpectrum = ({ size }) => <Svg size={size}><path d="M3 12h4l3-8 4 16 3-8h4" /></Svg>
export const IconTrash = ({ size }) => <Svg size={size}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>
export const IconChevronDown = ({ size = 14 }) => <Svg size={size}><path d="m6 9 6 6 6-6" /></Svg>
export const IconChevronRight = ({ size = 14 }) => <Svg size={size}><path d="m9 6 6 6-6 6" /></Svg>
export const IconMore = ({ size }) => <Svg size={size}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></Svg>
export const IconPencil = ({ size }) => <Svg size={size}><path d="M4 20h4L19 9l-4-4L4 16z" /></Svg>
export const IconCheck = ({ size }) => <Svg size={size}><path d="m5 12 5 5 9-10" /></Svg>
