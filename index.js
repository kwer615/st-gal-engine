/**
 * Douluo Gal Engine — SillyTavern Extension Entry Point
 * Zero Tavern Helper dependency. Safe clean re-init guard.
 */

import { mountSillyTavernAdapter } from './adapters/sillytavern.js';

async function bootstrap() {
    if (globalThis.DouluoGalEngine?.dispose) {
        try { globalThis.DouluoGalEngine.dispose(); } catch {}
    }
    const instance = await mountSillyTavernAdapter();
    if (instance) {
        globalThis.DouluoGalEngine = instance;
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        bootstrap().catch((err) => console.error('[douluo-gal-engine] init failed:', err));
    }, { once: true });
} else {
    bootstrap().catch((err) => console.error('[douluo-gal-engine] init failed:', err));
}
