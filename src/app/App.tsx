import type { ReactNode } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { BodyPage } from '../features/body/BodyPage';
import { MeasurementsPage } from '../features/body/MeasurementsPage';
import { ProgressPage } from '../features/review/ProgressPage';
import { ReviewPage } from '../features/review/ReviewPage';
import { BlocksPage } from '../features/workouts/BlocksPage';
import { CardioPage } from '../features/cardio/CardioPage';
import { CoachSettingsPage } from '../features/settings/CoachSettingsPage';
import { AddFoodPage } from '../features/nutrition/AddFoodPage';
import { CustomFoodPage } from '../features/nutrition/CustomFoodPage';
import { FoodPage } from '../features/nutrition/FoodPage';
import { MealsPage } from '../features/nutrition/MealsPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { TodayPage } from '../features/today/TodayPage';
import { ExercisePage, ExercisesPage } from '../features/workouts/ExercisePage';
import { PlatesPage } from '../features/workouts/PlatesPage';
import { ProgrammePage } from '../features/workouts/ProgrammePage';
import { RestTimerBar, RestTimerProvider } from '../features/workouts/RestTimer';
import { SessionPage } from '../features/workouts/SessionPage';
import { TrainPage } from '../features/workouts/TrainPage';
import { VolumePage } from '../features/workouts/VolumePage';

const TABS = [
  { to: '/', label: 'Today', icon: '◎' },
  { to: '/train', label: 'Train', icon: '▲' },
  { to: '/food', label: 'Food', icon: '◐' },
  { to: '/body', label: 'Body', icon: '◆' },
  { to: '/settings', label: 'Settings', icon: '≡' },
] as const;

function BottomNav(): ReactNode {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur">
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {TABS.map((t) => (
          <li key={t.to}>
            <NavLink
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                `flex h-full flex-col items-center justify-center text-xs ${isActive ? 'text-accent' : 'text-muted'}`
              }
            >
              <span className="text-lg leading-none" aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function App(): ReactNode {
  return (
    <BrowserRouter>
      <RestTimerProvider>
        <main className="mx-auto min-h-full max-w-lg">
          <Routes>
            <Route path="/" element={<TodayPage />} />
            <Route path="/train" element={<TrainPage />} />
            <Route path="/session/:id" element={<SessionPage />} />
            <Route path="/exercises" element={<ExercisesPage />} />
            <Route path="/exercise/:id" element={<ExercisePage />} />
            <Route path="/programme" element={<ProgrammePage />} />
            <Route path="/volume" element={<VolumePage />} />
            <Route path="/plates" element={<PlatesPage />} />
            <Route path="/food" element={<FoodPage />} />
            <Route path="/food/add" element={<AddFoodPage />} />
            <Route path="/food/new" element={<CustomFoodPage />} />
            <Route path="/food/edit/:id" element={<CustomFoodPage />} />
            <Route path="/food/meals" element={<MealsPage />} />
            <Route path="/body" element={<BodyPage />} />
            <Route path="/body/measurements" element={<MeasurementsPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/review/:week" element={<ReviewPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/blocks" element={<BlocksPage />} />
            <Route path="/cardio" element={<CardioPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/coach" element={<CoachSettingsPage />} />
          </Routes>
        </main>
        <RestTimerBar />
        <BottomNav />
      </RestTimerProvider>
    </BrowserRouter>
  );
}
