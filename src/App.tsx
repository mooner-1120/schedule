import { Layout } from './components/Layout';
import { EventEditor, TaskEditor } from './components/forms';
import { useReminderEngine, useRoute, useThemeEffect, useTimerEngine } from './hooks/engine';
import { Today } from './pages/Today';
import { Scheduler } from './pages/Scheduler';
import { Timer } from './pages/Timer';
import { Timetable } from './pages/Timetable';
import { Alarms } from './pages/Alarms';
import { Stats } from './pages/Stats';
import { Settings } from './pages/Settings';

export default function App() {
  const { page, params } = useRoute();
  useTimerEngine();
  useReminderEngine();
  useThemeEffect();

  let content;
  switch (page) {
    case 'scheduler': content = <Scheduler params={params} />; break;
    case 'timer': content = <Timer />; break;
    case 'timetable': content = <Timetable />; break;
    case 'alarms': content = <Alarms />; break;
    case 'stats': content = <Stats params={params} />; break;
    case 'settings': content = <Settings />; break;
    default: content = <Today />;
  }

  return (
    <Layout page={page}>
      {content}
      <TaskEditor />
      <EventEditor />
    </Layout>
  );
}
