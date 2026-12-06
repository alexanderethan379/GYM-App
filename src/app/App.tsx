import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ActionDock, dockHidden } from './ActionDock';
import { SectionMenuProvider } from './SectionMenu';
import { useProfile } from './hooks';
import { BadgeSync } from '../features/glance/useTodayStatus';
import { PrsPage } from '../features/progress/PrsPage';
import { ProgressionPage } from '../features/progress/ProgressionPage';
import { BodyPage } from '../features/body/BodyPage';
import { MeasurementsPage } from '../features/body/MeasurementsPage';
import { PhotosPage } from '../features/body/PhotosPage';
import { GlancePage } from '../features/glance/GlancePage';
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

/** Keeps the --dock CSS variable in step with the dock, so fixed bottom bars sit above it. */
function DockSpacing(): null {
  const { pathname } = useLocation();
  const hidden = dockHidden(pathname);
  useEffect(() => {
    document.documentElement.style.setProperty('--dock', hidden ? 'env(safe-area-inset-bottom)' : 'calc(84px + env(safe-area-inset-bottom))');
  }, [hidden]);
  return null;
}

/** Runs the icon badge only when it is switched on, so nothing extra runs otherwise. */
function Badge(): ReactNode {
  const profile = useProfile();
  return profile?.appBadge ? <BadgeSync /> : null;
}

export function App(): ReactNode {
  return (
    <BrowserRouter>
      <RestTimerProvider>
        <SectionMenuProvider>
        <DockSpacing />
        <Badge />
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
            <Route path="/body/photos" element={<PhotosPage />} />
            <Route path="/glance" element={<GlancePage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/review/:week" element={<ReviewPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/progression" element={<ProgressionPage />} />
            <Route path="/prs" element={<PrsPage />} />
            <Route path="/blocks" element={<BlocksPage />} />
            <Route path="/cardio" element={<CardioPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/coach" element={<CoachSettingsPage />} />
          </Routes>
        </main>
        <RestTimerBar />
        <ActionDock />
        </SectionMenuProvider>
      </RestTimerProvider>
    </BrowserRouter>
  );
}
