// Sets the look before the page is drawn, so it doesn't open in the wrong colors for a moment.
try { document.documentElement.dataset.look = localStorage.getItem('psyche-map-look') || 'paper'; } catch { document.documentElement.dataset.look = 'paper'; }
