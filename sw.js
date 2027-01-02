// Reçoit les notifications, même quand Eidorys est fermé. Ne garde rien en mémoire : l'appli vient toujours du réseau.
importScripts("anglais.js"); // `anglais`, pour ceux qui ont choisi cette langue
addEventListener("install", () => skipWaiting());
addEventListener("push", (e) => {
  const { titre, texte, lien } = e.data.json();
  e.waitUntil((async () => {
    const gardes = await (await caches.match("titres", { cacheName: "seenly-langue" }).catch(() => null))?.json(); // écrits par app.js, en anglais seulement
    for (const [fr, en] of gardes ?? []) anglais.titres.set(fr, en);
    const dire = gardes ? anglais.traduire : (x) => x;
    await registration.showNotification(dire(titre), { body: dire(texte), icon: "icone-192.png", tag: lien, data: lien });
  })());
});
addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const pages = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = pages.find((p) => p.url.startsWith(registration.scope));
    if (!page) return clients.openWindow(`./#${e.notification.data}`);
    await page.focus();
    page.postMessage(e.notification.data);
  })());
});
