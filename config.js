// Launchpad: your personal settings. The links themselves live in links.json.
// Edit this file; you don't need to touch app.js.
window.LAUNCHPAD = {
  // Name in the top left corner and in the browser tab.
  title: 'Launchpad',

  // Language of the texts on the page: 'en' (English) or 'nl' (Dutch).
  language: 'en',

  // Optional: date and number format, e.g. 'en-GB', 'en-US', 'nl-BE'. Follows the language when left out.
  // locale: 'en-GB',

  // Small labels after a link's name. Add any labels you like; 'hosts' is a list of host names
  // (a * is a wildcard, add :port to match one port). Use an empty list for no labels.
  // Colours: 'pub' (orange), 'id' (blue), 'vpn' (red).
  labels: [
    { text: 'public', color: 'pub', title: 'Reachable from the internet', hosts: ['photos.example.com', 'vault.example.com', 'ha.example.com'] },
    { text: 'id',     color: 'id',  title: 'Login with single sign-on',   hosts: ['photos.example.com', 'files.example.com', 'books.example.com', 'audiobooks.example.com', 'sonarr.example.com', 'radarr.example.com'] },
    { text: 'vpn',    color: 'vpn', title: 'Traffic goes out over a VPN', hosts: ['transmission.example.com', 'slskd.example.com', '100.64.0.10:9091'] }
  ],

  // Your own services get an i button with details (address, tailnet address, machine, status).
  // Links with "info" or "ts" in links.json get one anyway. News sites and the like don't need it.
  own: ['*.example.com', '100.*', '192.168.*'],

  // IP address -> machine name, for "runs on" in the i popup.
  machines: { '100.64.0.10': 'NAS', '100.64.0.20': 'Raspberry Pi' }
};
