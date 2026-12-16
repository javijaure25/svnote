import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // public/ketcher es Ketcher ya compilado (código de terceros): no se analiza
  globalIgnores(['dist', 'portable']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // useApp es el hook de AppContext: exportarlo junto al Provider es intencionado
      'react-refresh/only-export-components': ['error', { allowConstantExport: true, allowExportNames: ['useApp', 'AppContext'] }],
    },
  },
])
