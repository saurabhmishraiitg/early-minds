export default function SparkleField() {
  const dots = Array.from({ length: 14 }, (_, i) => ({
    id: i,
    left: `${(i * 17) % 100}%`,
    top: `${(i * 23) % 80}%`,
    delay: `${(i % 5) * 0.35}s`,
  }));
  return (
    <>
      {dots.map((d) => (
        <span
          key={d.id}
          className="em-sparkle"
          style={{ left: d.left, top: d.top, animationDelay: d.delay }}
        />
      ))}
    </>
  );
}
