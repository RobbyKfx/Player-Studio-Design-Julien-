/* data.js - fake data for the prototype, as plain JS objects.
   Loaded before app.js, which reads it from window.APP_DATA. */

window.APP_DATA = {
  product: {
    name: 'Player Studio'
  },

  // The player being edited.
  player: {
    name: 'Main site player',
    id: '54321987'
  },

  // Studio settings categories. `icon` must be a 24px icon name from ds/DS-GUIDE.md.
  nav: [
    { label: 'Playback',              icon: 'play',         href: '#' },
    { label: 'Look and feel',         icon: 'brush',        href: '#' },
    { label: 'Captions and audio',    icon: 'captions',     href: '#' },
    { label: 'Monetization & Access', icon: 'lock',         href: 'index.html', current: true },
    { label: 'Analytics',             icon: 'analytics',    href: '#' },
    { label: 'Plugins',               icon: 'integrations', href: '#' }
  ],

  // What the player shows when a field is left empty (also the input placeholders).
  freePreviewDefaults: {
    title: 'Free preview completed',
    message: 'Access to the rest of the content is restricted.',
    dismissLabel: 'OK',
    primaryLabel: 'Purchase now'
  },

  // The player's saved UIConf, before any free preview customization.
  // The form writes its settings to plugins.freePreview.
  uiconf: {
    provider: {
      partnerId: 1234567,
      uiConfId: 54321987
    },
    playback: {
      autoplay: false,
      muted: false
    },
    plugins: {
      kava: {}
    }
  }
};
