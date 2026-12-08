import { Calculator } from "./calculator/index.jsx";
import { Converter } from "./converter/index.jsx";
import { Clock } from "./local/clock.jsx";
import { FocusTimer } from "./local/focus-timer.jsx";
import { Lists } from "./local/lists.jsx";
import { Weather } from "./weather/index.jsx";
import { PictureOfTheDay } from "./wallpaper/index.jsx";

export const widgets = [
  { id: "pictureOfTheDay", title: "Picture of the Day", description: "A daily photo to use as your wallpaper", defaultEnabled: true, Component: PictureOfTheDay },
  { id: "clocks", title: "World clocks", description: "The time in your favorite cities", Component: Clock },
  { id: "focusTimer", title: "Focus timer", description: "Make time for focus and breaks", Component: FocusTimer },
  { id: "lists", title: "Lists", description: "Keep track of your to-dos", Component: Lists },
  { id: "converter", title: "Converter", description: "Convert units, currencies, time zones and dates", Component: Converter },
  { id: "calculator", title: "Calculator", description: "Quick sums with a keypad or your keyboard", Component: Calculator },
  { id: "weather", title: "Weather", description: "The forecast for a place you choose", Component: Weather },
];
