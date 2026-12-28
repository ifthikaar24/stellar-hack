const STEPS = [
  {
    title: "You pay the contract",
    text: "It takes your mUSDC only if it holds enough stock to cover the best cards you could draw.",
  },
  {
    title: "The contract draws",
    text: "A second transaction picks your cards. Keeping it separate stops buyers from cancelling a bad draw.",
  },
  {
    title: "The stock is yours",
    text: "The shares go straight to your wallet. If the draw fails for about 5 minutes, you can take your payment back.",
  },
];

export function Steps() {
  return (
    <section className="steps">
      <h2>What happens when you buy</h2>
      <ol>
        {STEPS.map(({ title, text }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <p className="steps-note">
        This is a demo, so you do have to trust it. Our server starts each draw and could see the result before you do,
        and the randomness is not independently verifiable.
      </p>
    </section>
  );
}
