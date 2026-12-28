/**
 * External Links
 * Adds links to external MWI tools in the left sidebar navigation
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';

class ExternalLinks {
    constructor() {
        this.unregisterObserver = null;
        this.addedContainers = new WeakSet(); // Track which specific containers have links
        this.isInitialized = false;
    }

    /**
     * Initialize external links feature
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('ui_externalLinks')) {
            return;
        }

        this.isInitialized = true;
        this.setupObserver();
    }

    /**
     * Setup DOM observer to watch for navigation bar
     */
    setupObserver() {
        const addOnce = (container) => {
            if (!container || this.addedContainers.has(container)) return;
            this.addLinks(container);
            this.addedContainers.add(container);
        };
        this.unregisterObserver = domObserver.onClass('ExternalLinks', 'NavigationBar_minorNavigationLinks', addOnce);
        addOnce(document.querySelector('[class*="NavigationBar_minorNavigationLinks"]'));
    }

    /**
     * Add external tool links to navigation bar
     * @param {HTMLElement} container - Navigation links container
     */
    addLinks(container) {
        const links = [
            {
                label: t('externalLinks.combatSim'),
                url: 'https://metzlii.github.io/metz-combat-simulator/',
            },
            {
                label: t('externalLinks.enhancelator'),
                url: 'https://doh-nuts.github.io/Enhancelator/',
            },
            {
                label: t('externalLinks.milkonomy'),
                url: 'https://hyhfish.github.io/milkonomy/#/dashboard',
            },
            {
                label: t('externalLinks.sockosCombatTracker'),
                url: 'https://sockosnewcombattracker.pages.dev/',
            },
            {
                label: t('externalLinks.mwilinks'),
                url: 'https://www.mwilinks.site/',
            },
        ];

        // Add each link (in reverse order so they appear in correct order when prepended)
        for (let i = links.length - 1; i >= 0; i--) {
            const link = links[i];
            this.addLink(container, link.label, link.url);
        }
    }

    /**
     * Add a single external link to the navigation
     * @param {HTMLElement} container - Navigation links container
     * @param {string} label - Link label
     * @param {string} url - External URL
     */
    addLink(container, label, url) {
        const div = document.createElement('div');
        div.setAttribute('class', 'NavigationBar_minorNavigationLink__31K7Y');
        div.dataset.mwiExternalLink = 'true';
        div.style.color = config.COLOR_ACCENT;
        div.style.cursor = 'pointer';
        div.textContent = label;

        div.addEventListener('click', () => {
            window.open(url, '_blank');
        });

        // Insert at the beginning (after Settings if it exists)
        container.insertAdjacentElement('afterbegin', div);
    }

    /**
     * Disable the external links feature
     */
    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        document.querySelectorAll('[data-mwi-external-link]').forEach((link) => link.remove());
        this.addedContainers = new WeakSet();
        this.isInitialized = false;
    }
}

const externalLinks = new ExternalLinks();

export default externalLinks;
