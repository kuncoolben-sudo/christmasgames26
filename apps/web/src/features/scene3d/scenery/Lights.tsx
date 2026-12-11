/**
 * The night-time light every scene shares: a cool sky/ground fill, a warm key light from the upper right (the moon and
 * the lanterns) and a faint blue rim from behind. The toon material turns the key light into a few flat bands.
 */
export function Lights() {
  return (
    <>
      <hemisphereLight args={['#bcd9ff', '#27406e', 1.15]} />
      <directionalLight position={[7, 13, 9]} intensity={2.3} color="#fff1d0" />
      <directionalLight position={[-9, 6, -7]} intensity={0.6} color="#7fb2ff" />
    </>
  );
}
