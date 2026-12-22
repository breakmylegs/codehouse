/**
 * Home: the Codehouse start picture the owner chose (made with ChatGPT, 2 Nov), reached from the command deck. It is a
 * picture, not a menu (owner, 17 Nov: "The start screen never had buttons"), and the window never stops on it: it opens
 * on the main screen (MAIN_ROUTE in store.ts).
 */
export function Home() {
  return (
    <div className="home-screen">
      {/* Persona round, 21 Dec (a screen reader user): every other page names itself with a heading; this one did not. */}
      <h1 className="sr-only">Home</h1>
      <div className="home-art">
        <img
          src="./codehouse/start-screen.png"
          alt="Codehouse, a roadhouse at night under a neon sign: AI chat, code, build. Your AI-powered coding house."
        />
      </div>
    </div>
  )
}
