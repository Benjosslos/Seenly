// Reçoit les notifications, même quand Seenly est fermé. Ne garde rien en mémoire : l'appli vient toujours du réseau.
addEventListener("install", () => skipWaiting());
addEventListener("push", (e) => {
  const { titre, texte, lien } = e.data.json();
  e.waitUntil(registration.showNotification(titre, { body: texte, icon: "icone-192.png", tag: lien, data: lien }));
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
