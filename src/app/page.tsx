import { HomePaste } from "@/components/home/HomePaste";
import { SavedList } from "@/components/home/SavedList";
import { FeedbackButton } from "@/components/feedback/FeedbackButton";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-10">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] leading-none font-bold tracking-wide">reptcgl</h1>
          <p className="text-muted mt-1 text-xs font-medium">Battle log viewer</p>
        </div>
        <FeedbackButton />
      </header>

      <HomePaste />
      <SavedList />

      <footer className="text-muted mt-auto text-xs">
        Fan project. Not affiliated with or endorsed by The Pokémon Company, Nintendo, Creatures or
        GAME FREAK. Card images and names belong to their respective owners.
      </footer>
    </main>
  );
}
