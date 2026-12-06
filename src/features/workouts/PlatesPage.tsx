import type { ReactNode } from 'react';
import { useProfile } from '../../app/hooks';
import { Card, PageHeader } from '../../ui/kit';
import { PlateCalculator } from './PlateCalculator';

export function PlatesPage(): ReactNode {
  const profile = useProfile();
  return (
    <div className="pb-dock">
      <PageHeader title="Plates" />
      <div className="px-4">
        <Card>
          <PlateCalculator barKg={profile?.barKg ?? 20} plates={profile?.platesKg ?? [25, 20, 15, 10, 5, 2.5, 1.25]} />
        </Card>
      </div>
    </div>
  );
}
