// Linting and static analysis. Check: npm run lint   Fix: npm run lint:fix
// Do not disable rules, raise thresholds or add eslint-disable comments to make a
// change pass: fix the code. A justified exception needs a reviewer-approved note in
// fe-changes.md.
import { readdirSync } from 'node:fs';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import checkFile from 'eslint-plugin-check-file';
import { flatConfigs as importXConfigs } from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Business modules: one folder each in src/features/<module>/.
const FEATURE_MODULES = readdirSync(new URL('src/features/', import.meta.url), {
    withFileTypes: true,
})
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const NO_PARENT_IMPORTS = {
    regex: '^\\.\\./',
    message: "Use the '@/' alias for imports outside the current folder.",
};
const MODULE_API = './src/features/*/api.ts';
const MODULE_REDUX = './src/features/*/redux/**';
const MODULE_COMPONENTS = './src/features/*/components/**';
const PUBLIC_API_MESSAGE = "Import another module through its public index: '@/features/<name>'.";
const NO_CSS_IMPORTS = {
    group: ['**/*.css'],
    message: 'Styles are SCSS: use a *.module.scss or the shared partials.',
};

const config = tseslint.config(
    { ignores: ['dist/', 'e2e-report/', 'node_modules/'] },
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    react.configs.flat.recommended,
    react.configs.flat['jsx-runtime'],
    reactHooks.configs.flat.recommended,
    jsxA11y.flatConfigs.strict,
    importXConfigs.recommended,
    importXConfigs.typescript,
    sonarjs.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: { ...globals.browser },
            parserOptions: {
                projectService: {
                    allowDefaultProject: [
                        'eslint.config.js',
                        'vite.config.ts',
                        'playwright.config.ts',
                    ],
                    defaultProject: './tsconfig.node.json',
                },
                tsconfigRootDir: import.meta.dirname,
            },
        },
        plugins: { 'check-file': checkFile },
        settings: {
            react: { version: 'detect' },
            'import-x/resolver': { typescript: { project: './tsconfig.json' } },
        },
        linterOptions: { reportUnusedDisableDirectives: 'error' },
        rules: {
            // Correctness
            eqeqeq: ['error', 'always'],
            'no-var': 'error',
            'prefer-const': 'error',
            'no-console': 'error',
            'no-implicit-coercion': 'error',
            'no-param-reassign': [
                'error',
                { props: true, ignorePropertyModificationsFor: ['state'] },
            ],

            // TypeScript
            '@typescript-eslint/explicit-module-boundary-types': 'error',
            '@typescript-eslint/consistent-type-imports': [
                'error',
                { fixStyle: 'inline-type-imports' },
            ],
            '@typescript-eslint/no-unused-vars': [
                'error',
                { argsIgnorePattern: '^_', ignoreRestSiblings: true },
            ],
            '@typescript-eslint/switch-exhaustiveness-check': 'error',

            // KISS: size and complexity limits
            complexity: ['error', 8],
            'max-depth': ['error', 3],
            'max-params': ['error', 4],
            'max-nested-callbacks': ['error', 3],
            'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
            'max-lines-per-function': [
                'error',
                { max: 60, skipBlankLines: true, skipComments: true },
            ],
            'no-nested-ternary': 'error',
            'no-else-return': ['error', { allowElseIf: false }],
            'sonarjs/cognitive-complexity': ['error', 10],

            // DRY
            'sonarjs/no-duplicate-string': ['error', { threshold: 3 }],
            'sonarjs/no-identical-functions': 'error',
            'import-x/no-duplicates': 'error',

            // Modules (the PSR-4 counterpart): ES modules only, one predictable file per export
            'import-x/no-commonjs': 'error',
            'import-x/no-amd': 'error',
            'import-x/first': 'error',
            'import-x/newline-after-import': 'error',
            'import-x/no-anonymous-default-export': 'error',
            'import-x/no-mutable-exports': 'error',
            'import-x/order': [
                'error',
                {
                    groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
                    'newlines-between': 'never',
                    pathGroups: [{ pattern: '@/**', group: 'internal' }],
                    alphabetize: { order: 'asc', caseInsensitive: true },
                },
            ],
            'react/jsx-filename-extension': ['error', { extensions: ['.tsx'] }],
            'check-file/folder-naming-convention': ['error', { 'src/**/': 'KEBAB_CASE' }],
            'check-file/filename-naming-convention': [
                'error',
                { 'src/**/*.tsx': 'PASCAL_CASE', 'src/**/*.ts': 'CAMEL_CASE' },
                { ignoreMiddleExtensions: true },
            ],

            // Naming (the PSR-1/PSR-12 counterpart; Prettier owns the formatting)
            camelcase: ['error', { properties: 'never' }],
            'new-cap': 'error',
            'func-style': ['error', 'declaration', { allowArrowFunctions: true }],
            'react/jsx-pascal-case': 'error',
            'react/function-component-definition': [
                'error',
                { namedComponents: 'function-declaration', unnamedComponents: 'arrow-function' },
            ],
            'react/hook-use-state': 'error',

            // Module boundaries: src/app (shell, store) -> src/features/<module> -> src/shared.
            // A feature is used through its index ('@/features/auth'), never its internals,
            // and imports from other folders use the '@/' alias instead of '../'.
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        NO_PARENT_IMPORTS,
                        NO_CSS_IMPORTS,
                        { group: ['@/features/*/*'], message: PUBLIC_API_MESSAGE },
                    ],
                },
            ],
            'import-x/no-restricted-paths': [
                'error',
                {
                    zones: [
                        {
                            target: './src/shared',
                            from: ['./src/features', './src/app'],
                            message: 'shared code depends on no feature or app code.',
                        },
                        {
                            target: './src/features',
                            from: './src/app',
                            message: 'A feature does not depend on the app shell.',
                        },
                        // Layers inside a module: components -> redux -> api.ts -> types.ts.
                        {
                            target: './src/features/*/types.ts',
                            from: [MODULE_API, MODULE_REDUX, MODULE_COMPONENTS],
                            message: 'types.ts depends on nothing.',
                        },
                        {
                            target: MODULE_API,
                            from: [MODULE_REDUX, MODULE_COMPONENTS],
                            message: 'api.ts depends only on types.ts and shared code.',
                        },
                        {
                            target: MODULE_REDUX,
                            from: MODULE_COMPONENTS,
                            message: 'redux/ does not depend on components/.',
                        },
                        {
                            target: MODULE_COMPONENTS,
                            from: [
                                MODULE_API,
                                './src/features/*/redux/reducer.ts',
                                './src/features/*/redux/sagas.ts',
                            ],
                            message:
                                'Components dispatch actions and read selectors; HTTP goes through sagas.',
                        },
                    ],
                },
            ],
            'import-x/no-cycle': 'error',
            'import-x/no-self-import': 'error',
            'import-x/no-useless-path-segments': 'error',

            // React
            'react/prop-types': 'off', // props are typed with TypeScript
            'react/jsx-no-useless-fragment': 'error',
            'react/no-array-index-key': 'error',
            'react/jsx-no-leaked-render': 'error',
            'react/no-danger': 'error',
            'react/jsx-no-target-blank': 'error',
        },
    },
    // Inside a module its own files are imported by full alias path
    // ('@/features/auth/redux/authSlice'); other modules only through their index.
    ...FEATURE_MODULES.map((name) => ({
        files: [`src/features/${name}/**`],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        NO_PARENT_IMPORTS,
                        NO_CSS_IMPORTS,
                        { regex: `^@/features/(?!${name}/)[^/]+/`, message: PUBLIC_API_MESSAGE },
                    ],
                },
            ],
        },
    })),
    {
        // Behaviour is verified end to end with Playwright in e2e/ against the real stack;
        // there are no unit or component tests in src/.
        files: ['src/**'],
        rules: {
            'check-file/filename-blocklist': [
                'error',
                { 'src/**/*.{test,spec}.{ts,tsx}': 'e2e/*.spec.ts' },
            ],
        },
    },
    {
        // Module layout: index.ts, api.ts and types.ts at the root, views in components/,
        // Redux in redux/ (actions.ts, reducer.ts, sagas.ts, selectors.ts).
        files: ['src/features/**'],
        rules: {
            'check-file/filename-blocklist': [
                'error',
                {
                    'src/features/**/*.{test,spec}.{ts,tsx}': 'e2e/*.spec.ts',
                    'src/features/*/!(index|api|types).ts':
                        'src/features/<module>/{index,api,types}.ts',
                    'src/features/*/*.tsx': 'src/features/<module>/components/*.tsx',
                    'src/features/*/!(*.*|components|redux)/**':
                        'src/features/<module>/{components,redux}/**',
                    'src/features/*/components/**/*.ts': 'src/features/<module>/components/*.tsx',
                    'src/features/*/redux/!(actions|reducer|sagas|selectors).ts':
                        'src/features/<module>/redux/{actions,reducer,sagas,selectors}.ts',
                    'src/features/*/redux/*.tsx': 'src/features/<module>/redux/*.ts',
                },
            ],
        },
    },
    {
        files: ['e2e/**/*.ts'],
        languageOptions: { globals: { ...globals.browser, ...globals.node } },
        rules: {
            'max-lines-per-function': 'off',
            'max-nested-callbacks': 'off',
            'sonarjs/no-duplicate-string': 'off',
        },
    },
    {
        // The frontend is TypeScript: JavaScript source files are not allowed in src/.
        files: ['src/**/*.{js,jsx}'],
        ...tseslint.configs.disableTypeChecked,
        rules: {
            ...tseslint.configs.disableTypeChecked.rules,
            'check-file/filename-blocklist': ['error', { 'src/**/*.{js,jsx}': '*.{ts,tsx}' }],
        },
    },
    {
        // Entry point: named by Vite convention, not after an export.
        files: ['src/main.tsx'],
        rules: { 'check-file/filename-naming-convention': 'off' },
    },
    {
        files: ['*.config.{js,ts}'],
        languageOptions: { globals: { ...globals.node } },
        // The dev proxy talks to the backend container over the internal Docker network.
        rules: { 'sonarjs/no-clear-text-protocols': 'off' },
    },
    {
        // The config file itself is plain JavaScript (ESLint loads it without a compiler).
        files: ['eslint.config.js'],
        ...tseslint.configs.disableTypeChecked,
        rules: {
            ...tseslint.configs.disableTypeChecked.rules,
            // Plugins document their configs as properties of the default export.
            'import-x/no-named-as-default-member': 'off',
        },
    },
    prettier,
);

export default config;
