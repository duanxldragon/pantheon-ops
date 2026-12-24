package schedule

import (
	"strings"
	"testing"
	"time"
)

func TestParseCronAcceptsMinimalGrammarAndNormalizes(t *testing.T) {
	cases := []struct {
		expr string
		want string
	}{
		{"*/5 * * * *", "*/5 * * * *"},
		{"0 0 1 1 0", "0 0 1 1 0"},
		{"15,45 8-18/2 1-5 1,6,12 *", "15,45 8-18/2 1-5 1,6,12 *"},
		{"  0   9 * * 1-5  ", "0 9 * * 1-5"},
		{"*/15 * * * *", "*/15 * * * *"},
		{"1-59/7 * * * *", "1-59/7 * * * *"},
	}
	for _, tc := range cases {
		parsed, err := ParseCron(tc.expr)
		if err != nil {
			t.Fatalf("ParseCron(%q) error = %v", tc.expr, err)
		}
		if parsed.Expr != tc.want {
			t.Fatalf("ParseCron(%q) normalized = %q, want %q", tc.expr, parsed.Expr, tc.want)
		}
	}
}

func TestParseCronRejectsUnsupportedOrOutOfRangeFields(t *testing.T) {
	invalid := []string{
		"",
		"* * * *",
		"* * * * * *",
		"60 * * * *",
		"* 24 * * *",
		"* * 0 * *",
		"* * 32 * *",
		"* * * 0 *",
		"* * * 13 *",
		"* * * * 7",
		"@daily",
		"@every 5m",
		"*/0 * * * *",
		"5/15 * * * *",
		"5-1 * * * *",
		"1--2 * * * *",
		"1/3,2 * * * *",
		"a * * * *",
		"* * * * L",
		"* * * * #",
		"*/+5 * * * *",
		"+1 * * * *",
		"1-+5 * * * *",
		strings.Repeat("1,", 70) + "1 * * * *",
	}
	for _, expr := range invalid {
		if _, err := ParseCron(expr); err == nil || err.Error() != keyCronInvalid {
			t.Fatalf("ParseCron(%q) = %v, want cronInvalid", expr, err)
		}
	}
}

func TestCronNextMatchesInExplicitTimezone(t *testing.T) {
	utc := time.UTC
	shanghai, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	schedule, err := ParseCron("0 9 * * 1-5")
	if err != nil {
		t.Fatal(err)
	}
	from := time.Date(2026, 12, 21, 0, 0, 30, 0, utc) // Monday 08:00 Shanghai
	next, err := schedule.Next(from, shanghai)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 12, 21, 9, 0, 0, 0, shanghai)
	if !next.Equal(want) {
		t.Fatalf("next = %s, want %s", next.Format(time.RFC3339), want.Format(time.RFC3339))
	}
	if next.Format(time.RFC3339) != "2026-12-21T09:00:00+08:00" {
		t.Fatalf("unexpected rendered timezone: %s", next.Format(time.RFC3339))
	}

	// Saturday local time jumps to Monday 09:00 Shanghai.
	fridayLate := time.Date(2026, 12, 19, 10, 0, 0, 0, shanghai)
	next, err = schedule.Next(fridayLate, shanghai)
	if err != nil {
		t.Fatal(err)
	}
	if want := time.Date(2026, 12, 21, 9, 0, 0, 0, shanghai); !next.Equal(want) {
		t.Fatalf("weekend next = %s, want %s", next, want)
	}
}

func TestCronNextImplementsListsRangesStepsAndDomDowSemantics(t *testing.T) {
	utc := time.UTC
	from := time.Date(2026, 12, 21, 10, 1, 0, 0, utc) // Monday
	step, _ := ParseCron("*/5 * * * *")
	next, err := step.Next(from, utc)
	if err != nil || !next.Equal(time.Date(2026, 12, 21, 10, 5, 0, 0, utc)) {
		t.Fatalf("step next = %v, %v", next, err)
	}
	hours, _ := ParseCron("0 8-10/2 * * *")
	next, err = hours.Next(from, utc)
	if err != nil || next.Hour() != 8 || next.Day() != 22 {
		t.Fatalf("window next = %s, %v", next, err)
	}
	lists, _ := ParseCron("15,45 * * * *")
	next, err = lists.Next(from, utc)
	if err != nil || next.Minute() != 15 || next.Hour() != 10 {
		t.Fatalf("list next = %s, %v", next, err)
	}

	// When both day-of-month and day-of-week are restricted, standard cron OR
	// semantics applies: next Sunday (Dec 27) wins over Jan 1.
	orCron, _ := ParseCron("0 0 1 * 0")
	next, err = orCron.Next(from, utc)
	if err != nil {
		t.Fatal(err)
	}
	if want := time.Date(2026, 12, 27, 0, 0, 0, 0, utc); !next.Equal(want) {
		t.Fatalf("dom/dow OR next = %s, want %s", next, want)
	}
	domOnly, _ := ParseCron("0 0 1 * *")
	next, err = domOnly.Next(from, utc)
	if err != nil || !next.Equal(time.Date(2027, 1, 1, 0, 0, 0, 0, utc)) {
		t.Fatalf("dom-only next = %s, %v", next, err)
	}
	leap, _ := ParseCron("0 0 29 2 *")
	next, err = leap.Next(from, utc)
	if err != nil || !next.Equal(time.Date(2028, 2, 29, 0, 0, 0, 0, utc)) {
		t.Fatalf("leap next = %s, %v", next, err)
	}
	// A "*"-prefixed day field (including */1) is a wildcard and combines with
	// a restricted weekday using standard cron AND semantics.
	wild, _ := ParseCron("0 0 */1 * 1")
	next, err = wild.Next(from, utc)
	if err != nil || !next.Equal(time.Date(2026, 12, 28, 0, 0, 0, 0, utc)) {
		t.Fatalf("star-prefixed wildcard next = %s, %v", next, err)
	}
}

func TestCronNextSkipsNonexistentDSTWallClockTime(t *testing.T) {
	newYork, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	schedule, err := ParseCron("30 2 * * *")
	if err != nil {
		t.Fatal(err)
	}
	from := time.Date(2026, 3, 7, 12, 0, 0, 0, newYork)
	next, err := schedule.Next(from, newYork)
	if err != nil {
		t.Fatal(err)
	}
	// 2026-03-08 02:30 does not exist in New York; the next valid match is Mar 9.
	if want := time.Date(2026, 3, 9, 2, 30, 0, 0, newYork); !next.Equal(want) {
		t.Fatalf("DST next = %s, want %s", next.Format(time.RFC3339), want.Format(time.RFC3339))
	}

	// On fall-back day 01:30 occurs twice; the schedule fires once and then
	// advances to the next calendar day rather than repeating the same hour.
	fall, err := ParseCron("30 1 * * *")
	if err != nil {
		t.Fatal(err)
	}
	beforeFallBack := time.Date(2026, 10, 31, 12, 0, 0, 0, newYork)
	first, err := fall.Next(beforeFallBack, newYork)
	if err != nil {
		t.Fatal(err)
	}
	second, err := fall.Next(first, newYork)
	if err != nil {
		t.Fatal(err)
	}
	if first.Day() != 1 || first.Hour() != 1 || first.Minute() != 30 ||
		second.Day() != 2 || second.Hour() != 1 || second.Minute() != 30 {
		t.Fatalf("fall-back next = %s then %s", first.Format(time.RFC3339), second.Format(time.RFC3339))
	}
}

func TestParseTimezoneAndPreviewCron(t *testing.T) {
	name, loc, err := ParseTimezone("")
	if err != nil || name != "UTC" || loc != time.UTC {
		t.Fatalf("default timezone = %s %v %v", name, loc, err)
	}
	for _, raw := range []string{"Local", "Mars/Olympus", "UTC\x00"} {
		if _, _, err := ParseTimezone(raw); err == nil || err.Error() != keyTimezoneInvalid {
			t.Fatalf("ParseTimezone(%q) = %v, want timezoneInvalid", raw, err)
		}
	}
	from := time.Date(2026, 12, 21, 0, 1, 0, 0, time.UTC)
	expr, tz, next, err := PreviewCron("  0 9 * * *  ", "Asia/Shanghai", from, 5)
	if err != nil {
		t.Fatal(err)
	}
	if expr != "0 9 * * *" || tz != "Asia/Shanghai" || len(next) != 5 {
		t.Fatalf("unexpected preview: %q %q %d", expr, tz, len(next))
	}
	if got := next[0].Format(time.RFC3339); got != "2026-12-21T09:00:00+08:00" {
		t.Fatalf("first preview = %s", got)
	}
	if got := next[4].Format(time.RFC3339); got != "2026-12-25T09:00:00+08:00" {
		t.Fatalf("fifth preview = %s", got)
	}
	if _, _, _, err := PreviewCron("0 0 31 2 *", "UTC", from, 5); err == nil {
		t.Fatal("expected impossible cron to fail preview")
	}
}
