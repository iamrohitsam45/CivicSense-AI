export const locate = () =>
  new Promise<{ lat: number; lng: number; accuracy: number }>((ok, no) => {
    if (!navigator.geolocation) return no(new Error('This browser cannot share your location. Tap the map to choose the place.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => no(new Error(e.code === 1 ? 'Location permission is off. Tap the map to choose the place.' : 'Your location could not be found. Tap the map to choose the place.')),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  });
