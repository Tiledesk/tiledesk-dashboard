import { daysOf, workingHoursOf } from './calendar-settings.component';

describe('CalendarSettings hours', () => {
  it('shows the seven days, Monday first, open where Calendo has ranges', () => {
    const days = daysOf({ '1': [['09:00', '13:00'], ['14:00', '18:00']], '6': [['09:00', '12:00']] }, 'en');
    expect(days.map(d => d.day)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(days[0].label).toBe('Monday');
    expect(days[0].ranges).toEqual([{ from: '09:00', to: '13:00' }, { from: '14:00', to: '18:00' }]);
    expect(days.filter(d => d.open).map(d => d.day)).toEqual(['1', '6']);
  });

  it('gives back the open days only, as Calendo wants them', () => {
    const days = daysOf({ '1': [['09:00', '18:00']] }, 'it');
    days[1].open = true;
    days[1].ranges = [{ from: '10:00', to: '12:00' }];
    expect(workingHoursOf(days)).toEqual({ '1': [['09:00', '18:00']], '2': [['10:00', '12:00']] });
  });

  it('refuses ranges out of order and a week without open days', () => {
    const days = daysOf({ '1': [['09:00', '18:00']] }, 'en');
    days[0].ranges = [{ from: '14:00', to: '18:00' }, { from: '09:00', to: '13:00' }];
    expect(workingHoursOf(days)).toBe('CalendarSettings.ErrorHours');
    days[0].ranges = [{ from: '18:00', to: '09:00' }];
    expect(workingHoursOf(days)).toBe('CalendarSettings.ErrorHours');
    days[0].open = false;
    expect(workingHoursOf(days)).toBe('CalendarSettings.ErrorNoDay');
  });
});
