package schedule

import (
	"errors"
	"strconv"
	"strings"
	"time"
	// Embed the IANA timezone database so cron schedules resolve named
	// locations on hosts without a system tzdata package.
	_ "time/tzdata"
)

const (
	cronFieldCount  = 5
	cronSearchDays  = 366 * 10
	minutesPerDay   = 24 * 60
	cronMinuteMin   = 0
	cronMinuteMax   = 59
	cronHourMin     = 0
	cronHourMax     = 23
	cronDayMin      = 1
	cronDayMax      = 31
	cronMonthMin    = 1
	cronMonthMax    = 12
	cronWeekdayMin  = 0
	cronWeekdayMax  = 6
	defaultTimezone = "UTC"
)

func digitsOnly(value string) bool {
	if value == "" {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

// CronSchedule is a parsed five-field cron expression (minute hour day-of-month
// month day-of-week). It intentionally supports only the minimal subset
// documented by the CMDB scheduler center; macros, seconds, years, L/W/# and
// aliases are rejected.
type CronSchedule struct {
	Expr        string
	minute      uint64
	hour        uint64
	dom         uint64
	month       uint64
	dow         uint64
	domWildcard bool
	dowWildcard bool
}

// parseCronStep splits one segment into its range part and step. A segment
// without "/" has step 1 and hasStep false.
func parseCronStep(segment string) (rangePart string, step int, hasStep, ok bool) {
	rangePart = segment
	step = 1
	idx := strings.Index(segment, "/")
	if idx < 0 {
		return rangePart, step, false, true
	}
	if strings.Contains(segment[idx+1:], "/") {
		return "", 0, true, false
	}
	rangePart = segment[:idx]
	stepRaw := segment[idx+1:]
	if rangePart == "" || !digitsOnly(stepRaw) {
		return "", 0, true, false
	}
	parsedStep, err := strconv.Atoi(stepRaw)
	if err != nil || parsedStep <= 0 {
		return "", 0, true, false
	}
	return rangePart, parsedStep, true, true
}

func parseCronRange(rangePart string, lower, upper int) (int, int, bool) {
	if rangePart == "*" {
		return lower, upper, true
	}
	if strings.Contains(rangePart, "-") {
		if strings.Count(rangePart, "-") != 1 {
			return 0, 0, false
		}
		parts := strings.SplitN(rangePart, "-", 2)
		if !digitsOnly(parts[0]) || !digitsOnly(parts[1]) {
			return 0, 0, false
		}
		a, errA := strconv.Atoi(parts[0])
		b, errB := strconv.Atoi(parts[1])
		if errA != nil || errB != nil || a < lower || b > upper || a > b {
			return 0, 0, false
		}
		return a, b, true
	}
	if !digitsOnly(rangePart) {
		return 0, 0, false
	}
	value, err := strconv.Atoi(rangePart)
	if err != nil || value < lower || value > upper {
		return 0, 0, false
	}
	return value, value, true
}

func parseCronField(raw string, lower, upper int) (uint64, error) {
	if raw == "" {
		return 0, errors.New(keyCronInvalid)
	}
	set := uint64(0)
	for _, segment := range strings.Split(raw, ",") {
		if segment == "" {
			return 0, errors.New(keyCronInvalid)
		}
		rangePart, step, hasStep, ok := parseCronStep(segment)
		if !ok {
			return 0, errors.New(keyCronInvalid)
		}
		isRangeOrWildcard := rangePart == "*" || strings.Contains(rangePart, "-")
		if hasStep && !isRangeOrWildcard {
			// The minimal grammar allows steps only on * or a-b ranges.
			return 0, errors.New(keyCronInvalid)
		}
		start, end, ok := parseCronRange(rangePart, lower, upper)
		if !ok {
			return 0, errors.New(keyCronInvalid)
		}
		for value := start; value <= end; value += step {
			set |= uint64(1) << (value & 63)
		}
	}
	if set == 0 {
		return 0, errors.New(keyCronInvalid)
	}
	return set, nil
}

// ParseCron parses and normalizes one five-field cron expression.
func ParseCron(raw string) (*CronSchedule, error) {
	fields := strings.Fields(raw)
	if len(fields) != cronFieldCount {
		return nil, errors.New(keyCronInvalid)
	}
	normalized := strings.Join(fields, " ")
	if len(normalized) > maxCronExprBytes {
		return nil, errors.New(keyCronInvalid)
	}
	minute, err := parseCronField(fields[0], cronMinuteMin, cronMinuteMax)
	if err != nil {
		return nil, err
	}
	hour, err := parseCronField(fields[1], cronHourMin, cronHourMax)
	if err != nil {
		return nil, err
	}
	dom, err := parseCronField(fields[2], cronDayMin, cronDayMax)
	if err != nil {
		return nil, err
	}
	month, err := parseCronField(fields[3], cronMonthMin, cronMonthMax)
	if err != nil {
		return nil, err
	}
	dow, err := parseCronField(fields[4], cronWeekdayMin, cronWeekdayMax)
	if err != nil {
		return nil, err
	}
	return &CronSchedule{
		Expr:        normalized,
		minute:      minute,
		hour:        hour,
		dom:         dom,
		month:       month,
		dow:         dow,
		domWildcard: strings.HasPrefix(fields[2], "*"),
		dowWildcard: strings.HasPrefix(fields[4], "*"),
	}, nil
}

// ParseTimezone validates an explicit IANA timezone name; empty defaults to
// UTC and the process-local "Local" alias is rejected to keep scheduling
// semantics explicit.
func ParseTimezone(raw string) (string, *time.Location, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		name = defaultTimezone
	}
	if len(name) > maxTimezoneBytes || strings.ContainsAny(name, "\x00\r\n\t") || name == "Local" {
		return "", nil, errors.New(keyTimezoneInvalid)
	}
	location, err := time.LoadLocation(name)
	if err != nil {
		return "", nil, errors.New(keyTimezoneInvalid)
	}
	return name, location, nil
}

func (c *CronSchedule) has(set uint64, value int) bool {
	return value >= 0 && value < 64 && set&(uint64(1)<<(value&63)) != 0
}

func (c *CronSchedule) dayMatches(day time.Time) bool {
	domMatch := c.has(c.dom, day.Day())
	dowMatch := c.has(c.dow, int(day.Weekday()))
	if c.domWildcard || c.dowWildcard {
		return domMatch && dowMatch
	}
	return domMatch || dowMatch
}

// Next returns the next fire time strictly after from in loc. Both day-of-
// month and day-of-week are combined with standard cron OR semantics when
// both are restricted. Nonexistent DST wall-clock times are skipped to the
// next valid match; repeated fall-back times fire once.
func (c *CronSchedule) findMinuteMatch(day, start time.Time, loc *time.Location, startMinute int) (time.Time, bool) {
	for minute := startMinute; minute < minutesPerDay; minute++ {
		hour := minute / 60
		minuteOfHour := minute % 60
		if !c.has(c.hour, hour) || !c.has(c.minute, minuteOfHour) {
			continue
		}
		candidate := time.Date(day.Year(), day.Month(), day.Day(), hour, minuteOfHour, 0, 0, loc)
		if candidate.Hour() != hour || candidate.Minute() != minuteOfHour ||
			candidate.Day() != day.Day() || candidate.Month() != day.Month() {
			continue
		}
		if !candidate.Before(start) {
			return candidate, true
		}
	}
	return time.Time{}, false
}

func (c *CronSchedule) Next(from time.Time, loc *time.Location) (time.Time, error) {
	if c == nil {
		return time.Time{}, errors.New(keyCronInvalid)
	}
	if loc == nil {
		loc = time.UTC
	}
	local := from.In(loc).Truncate(time.Minute)
	start := local.Add(time.Minute)
	dayStart := time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, loc)
	for offset := 0; offset <= cronSearchDays; offset++ {
		day := dayStart.AddDate(0, 0, offset)
		if !c.has(c.month, int(day.Month())) || !c.dayMatches(day) {
			continue
		}
		startMinute := 0
		if offset == 0 {
			startMinute = start.Hour()*60 + start.Minute()
		}
		if candidate, ok := c.findMinuteMatch(day, start, loc, startMinute); ok {
			return candidate, nil
		}
	}
	return time.Time{}, errors.New(keyCronInvalid)
}

// PreviewCron validates a cron expression/timezone pair and returns normalized
// values plus the next count fire times (server-authoritative, timezone-aware).
func PreviewCron(expr, timezone string, from time.Time, count int) (string, string, []time.Time, error) {
	schedule, err := ParseCron(expr)
	if err != nil {
		return "", "", nil, err
	}
	name, location, err := ParseTimezone(timezone)
	if err != nil {
		return "", "", nil, err
	}
	if count <= 0 {
		count = 5
	}
	if count > 20 {
		count = 20
	}
	next := make([]time.Time, 0, count)
	cursor := from
	for i := 0; i < count; i++ {
		fireAt, nextErr := schedule.Next(cursor, location)
		if nextErr != nil {
			return "", "", nil, nextErr
		}
		next = append(next, fireAt)
		cursor = fireAt
	}
	return schedule.Expr, name, next, nil
}
