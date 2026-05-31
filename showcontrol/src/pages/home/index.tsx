import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { routeTitles } from '../routeTitles';

const PAGE_TITLE = routeTitles.home;

export default function HomePage() {
  useEffect(() => {
    document.title = PAGE_TITLE;
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background text-foreground">
      <h1 className="text-3xl font-bold font-mono text-primary mb-8">LightLink</h1>
      <nav className="flex flex-col gap-4">
        <Link
          to="/wled"
          className="px-6 py-3 rounded-md bg-primary/10 border border-primary/30 text-primary font-mono text-sm hover:bg-primary/20 transition-colors text-center"
        >
          WLED Control
        </Link>
        <Link
          to="/songs"
          className="px-6 py-3 rounded-md bg-primary/10 border border-primary/30 text-primary font-mono text-sm hover:bg-primary/20 transition-colors text-center"
        >
          Segment Editor
        </Link>
        <Link
          to="/settings"
          className="px-6 py-3 rounded-md bg-primary/10 border border-primary/30 text-primary font-mono text-sm hover:bg-primary/20 transition-colors text-center"
        >
          Settings
        </Link>
      </nav>
    </div>
  );
}
