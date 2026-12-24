/**
 * Asset Manifest Utility
 *
 * Resolves current webpack hashed sprite URLs without hardcoding hashes that break
 * on game updates. The main bundle the page is running names them; asset-manifest.json
 * is the fallback, as it can still list the previous build's files after a patch.
 */

import { getGameOrigin } from './game-origin.js';

const MANIFEST_URL = `${getGameOrigin()}/asset-manifest.json`;

// Sprite keys to extract from the manifest (key → sprite name)
const SPRITE_KEYS = {
    actions: 'actions_sprite',
    items: 'items_sprite',
    monsters: 'combat_monsters_sprite',
    misc: 'misc_sprite',
    abilities: 'abilities_sprite',
    skills: 'skills_sprite',
};

let manifestPromise = null;
let cachedUrls = null;

/**
 * Sprite URLs named by the main bundle this page loaded.
 * @returns {Promise<Object>} Map of sprite key → URL, empty if the bundle can't be read
 */
async function readBundleSprites() {
    try {
        const script = globalThis.document?.querySelector('script[src*="/static/js/main."]');
        if (!script) return {};

        // The file name carries a content hash, so the browser's cached copy is always right
        const response = await fetch(script.src, { cache: 'force-cache' });
        if (!response.ok) return {};
        const source = await response.text();

        const urls = {};
        for (const [key, spriteName] of Object.entries(SPRITE_KEYS)) {
            const match = source.match(new RegExp(`static/media/${spriteName}\\.[0-9a-f]+\\.svg`));
            if (match) urls[key] = `/${match[0]}`;
        }
        return urls;
    } catch (error) {
        console.warn('[AssetManifest] Error reading the game bundle:', error);
        return {};
    }
}

/**
 * Parse the asset manifest.
 * @returns {Promise<Object>} Map of sprite key → URL, empty on failure
 */
async function readManifestSprites() {
    try {
        const response = await fetch(MANIFEST_URL);
        if (!response.ok) {
            console.warn('[AssetManifest] Failed to fetch manifest:', response.status);
            return {};
        }

        const manifest = await response.json();
        const files = manifest.files || manifest; // handle both formats

        const urls = {};
        for (const [key, spriteName] of Object.entries(SPRITE_KEYS)) {
            // Find the entry whose key contains the sprite name and ends in .svg
            const entry = Object.entries(files).find(([k]) => k.includes(spriteName) && k.endsWith('.svg'));
            if (entry) {
                // Values may be relative paths like /static/media/...
                urls[key] = entry[1];
            }
        }
        return urls;
    } catch (error) {
        console.warn('[AssetManifest] Error fetching manifest:', error);
        return {};
    }
}

/**
 * Resolve a map of sprite name → URL.
 * Result is cached for the lifetime of the page.
 * @returns {Promise<Object>} Map of sprite key → full URL
 */
async function fetchManifest() {
    if (cachedUrls) return cachedUrls;
    if (manifestPromise) return manifestPromise;

    manifestPromise = (async () => {
        let urls = await readBundleSprites();
        const complete = Object.keys(SPRITE_KEYS).every((key) => urls[key]);
        if (!complete) urls = { ...(await readManifestSprites()), ...urls };

        if (Object.keys(urls).length > 0) cachedUrls = urls;
        else manifestPromise = null;
        return urls;
    })();

    return manifestPromise;
}

/**
 * Get a specific sprite URL by key.
 * @param {'actions'|'items'|'monsters'|'misc'|'abilities'|'skills'} key
 * @returns {Promise<string|null>}
 */
async function getSpriteUrl(key) {
    const urls = await fetchManifest();
    return urls[key] || null;
}

export default {
    fetchManifest,
    getSpriteUrl,
};
