import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getGreetingPeriod, getGreetingUpdateDelay } from './greeting';

export function useGreetingPeriod() {
  const [period, setPeriod] = useState(() => getGreetingPeriod(new Date()));
  const currentPeriod = useRef(period);
  useFocusEffect(useCallback(() => {
    let active = AppState.currentState === null || AppState.currentState === 'active';
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const update = () => {
      cancel();
      if (disposed || !active) return;
      const now = new Date();
      const next = getGreetingPeriod(now);
      if (currentPeriod.current !== next) { currentPeriod.current = next; setPeriod(next); }
      timer = setTimeout(update, getGreetingUpdateDelay(now));
    };
    const subscription = AppState.addEventListener('change', state => { active = state === 'active'; update(); });
    update();
    return () => { disposed = true; cancel(); subscription.remove(); };
  }, []));
  return period;
}
