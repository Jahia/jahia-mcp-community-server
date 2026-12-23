/// <reference types="vitest/config" />
import {defineConfig} from 'vite';
import jahiaFederationPlugin from '@jahia/vite-federation-plugin';
import sbom from 'rollup-plugin-sbom';

// The federation plugin builds the remote for the app-shell (production React, emitted assets):
// Vitest runs the sources as they are, without it.
const isVitest = Boolean(process.env.VITEST);
const mocks = new URL('./src/javascript/__mocks__/', import.meta.url).pathname;

export default defineConfig({
    build: {
        outDir: 'src/main/resources/javascript/apps'
    },
    plugins: isVitest ? [] : [
        jahiaFederationPlugin({
            exposes: {
                './init': './src/javascript/init.js'
            }
        }),
        sbom({specVersion: '1.4', rootComponentType: 'library', outDir: 'bom'})
    ],
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/javascript/**/*.test.{js,jsx}'],
        setupFiles: ['./vitest.setup.js'],
        clearMocks: true,
        // Libraries not needed for unit logic are replaced by the mocks of src/javascript/__mocks__
        alias: {
            '@jahia/moonstone': mocks + 'moonstone.js',
            'react-i18next': mocks + 'react-i18next.js',
            '@apollo/client': mocks + 'apollo-client.js'
        },
        // `styles.foo` is the class name 'foo', as identity-obj-proxy gave under Jest
        css: {
            modules: {classNameStrategy: 'non-scoped'}
        },
        // Coverage is measured on every `yarn test` and guarded by thresholds (TEST-10). Console
        // reporters only: no coverage/ directory is written into the working tree.
        coverage: {
            enabled: true,
            provider: 'v8',
            include: ['src/javascript/**/*.{js,jsx}'],
            exclude: [
                'src/javascript/**/__tests__/**',
                'src/javascript/**/__mocks__/**',
                // Jahia entry points: module registration only, exercised in Jahia, not in Vitest.
                'src/javascript/index.js',
                'src/javascript/init.js',
                'src/javascript/CommunityMcpConfig/register.jsx'
            ],
            reporter: ['text', 'text-summary'],
            thresholds: {statements: 95, lines: 95, branches: 90, functions: 95}
        }
    }
});
