// GleeLume deployment configuration (loaded before the game scripts).
//
// gameServerUrl:
//   ''  -> the game server is on the same origin as this page. This is what you
//          want when the Node server in /server is hosting the whole site
//          (http://localhost:8080 locally, or your deployed Node URL).
//   'https://your-game-server.example' -> use a separately hosted GleeLume game
//          server when this page is served from a static host such as GitHub Pages.
//
// Example for GitHub Pages + a Node backend on Render/Railway/Fly:
//   window.GLEELUME_CONFIG = { gameServerUrl: 'https://gleelume-mystery.onrender.com' };
window.GLEELUME_CONFIG = {
  gameServerUrl: window.location.hostname === 'jp1556352.github.io' ? 'https://gleelume-mystery.onrender.com' : '',
};

