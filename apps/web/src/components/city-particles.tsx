const particles = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 37) % 97}%`,
  top: `${((i * 23) % 87) + 12}%`,
  animationDelay: `${(-i * 0.67).toFixed(2)}s`,
}));

export function CityParticles() {
  return (
    <>
      {particles.map((style, index) => (
        <i key={index} style={style} aria-hidden="true" />
      ))}
    </>
  );
}
