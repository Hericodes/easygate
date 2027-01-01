import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { colors } from "../theme";

/** Every event is in Nigeria, so dates are picked in Lagos time wherever the phone thinks it is. */
const timeZoneName = "Africa/Lagos";

type Props = { value: Date; minimum?: Date; maximum?: Date; onPick: (value: Date) => void };

const toTheMinute = (d: Date) => new Date(Math.floor(d.getTime() / 60_000) * 60_000);

/** Android's own dialogs: the day, then the time. Cancelling either changes nothing. */
export function openDateDialogs({ value, minimum, maximum, onPick }: Props) {
  DateTimePickerAndroid.open({
    mode: "date",
    value,
    minimumDate: minimum,
    maximumDate: maximum,
    timeZoneName,
    onValueChange: (_event, day) =>
      DateTimePickerAndroid.open({ mode: "time", value: day, timeZoneName, onValueChange: (_e, picked) => onPick(toTheMinute(picked)) }),
  });
}

/** iPhone's calendar with the time underneath, for a sheet. */
export function InlineDatePicker({ value, minimum, maximum, onPick }: Props) {
  return (
    <DateTimePicker
      mode="datetime"
      display="inline"
      value={value}
      minimumDate={minimum}
      maximumDate={maximum}
      timeZoneName={timeZoneName}
      accentColor={colors.brand}
      themeVariant="light"
      onValueChange={(_event, picked) => onPick(toTheMinute(picked))}
    />
  );
}
