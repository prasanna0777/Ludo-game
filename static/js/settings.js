(function () {
  "use strict";

  const soundToggle = document.getElementById("soundToggle");
  const musicToggle = document.getElementById("musicToggle");
  const darkToggle = document.getElementById("darkToggle");

  function loadPrefs() {
    const sound = localStorage.getItem("ludo_sound");
    const music = localStorage.getItem("ludo_music");
    const dark = localStorage.getItem("ludo_dark");
    if (soundToggle) soundToggle.checked = sound !== "off";
    if (musicToggle) musicToggle.checked = music === "on";
    if (darkToggle) darkToggle.checked = dark === "on";
    document.body.classList.toggle("dark-mode", dark === "on");
  }
  loadPrefs();

  if (soundToggle)
    soundToggle.addEventListener("change", () =>
      localStorage.setItem("ludo_sound", soundToggle.checked ? "on" : "off")
    );
  if (musicToggle)
    musicToggle.addEventListener("change", () =>
      localStorage.setItem("ludo_music", musicToggle.checked ? "on" : "off")
    );
  if (darkToggle)
    darkToggle.addEventListener("change", () => {
      localStorage.setItem("ludo_dark", darkToggle.checked ? "on" : "off");
      document.body.classList.toggle("dark-mode", darkToggle.checked);
    });

  const openSettings = document.getElementById("openSettings");
  const settingsModal = document.getElementById("settingsModal");
  const closeSettings = document.getElementById("closeSettings");
  if (openSettings)
    openSettings.addEventListener("click", () => settingsModal.classList.remove("hidden"));
  if (closeSettings)
    closeSettings.addEventListener("click", () => settingsModal.classList.add("hidden"));

  const openStats = document.getElementById("openStats");
  const statsModal = document.getElementById("statsModal");
  const closeStats = document.getElementById("closeStats");
  if (openStats)
    openStats.addEventListener("click", async () => {
      statsModal.classList.remove("hidden");
      const content = document.getElementById("statsContent");
      content.textContent = "Loading...";
      try {
        const res = await fetch("/api/stats/");
        const data = await res.json();
        if (!data.total_matches) {
          content.textContent = "No matches played yet. Go win one!";
        } else {
          const wins = Object.entries(data.wins_by_color)
            .map(([c, n]) => `${c}: ${n}`)
            .join(" · ");
          content.innerHTML = `<p><strong>${data.total_matches}</strong> matches played</p><p>${wins}</p>`;
        }
      } catch (e) {
        content.textContent = "Couldn't load statistics.";
      }
    });
  if (closeStats) closeStats.addEventListener("click", () => statsModal.classList.add("hidden"));
})();
