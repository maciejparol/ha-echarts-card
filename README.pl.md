<div align="center">

<img alt="ECharts Card: wykresy dla Home Assistant" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/hero.svg" width="100%">

# ECharts Card dla Home Assistant

**Wykresy na dashboard, zbudowane na [Apache ECharts](https://echarts.apache.org).**
Historia i statystyki długoterminowe jako świecące linie, obszary, słupki i
pasma min–maks; wskaźniki i pierścienie; wykresy kołowe; mapy ciepła
godzina × dzień; kalendarze; osie czasu stanów; przepływy energii.

[![CI](https://github.com/maciejparol/ha-echarts-card/actions/workflows/ci.yml/badge.svg)](https://github.com/maciejparol/ha-echarts-card/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/maciejparol/ha-echarts-card?sort=semver)](https://github.com/maciejparol/ha-echarts-card/releases)
[![HACS](https://img.shields.io/badge/HACS-default-41BDF5.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maciejparol&repository=ha-echarts-card&category=plugin)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2025.6%2B-18BCF2.svg)](https://www.home-assistant.io/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[▶ Demo na żywo](https://maciejparol.github.io/ha-echarts-card/?lang=pl)** — każdy rodzaj wykresu w przeglądarce, z gotowym YAML

**W oficjalnym sklepie HACS:** wystarczy wyszukać **ECharts Card**, bez dodawania własnego repozytorium

[![Otwórz to repozytorium w HACS w swoim Home Assistant.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maciejparol&repository=ha-echarts-card&category=plugin)

</div>

> 🇬🇧 Pełna dokumentacja wszystkich opcji jest w [README.md](README.md);
> nazwy opcji są takie same.

## Co potrafi

- **Boxploty** każdego dnia: kwartyle, mediana i skrajne wartości.
- **Pasmo między dwiema encjami** (`upper`), serie ukryte na początku
  (`show.hidden_by_default`) i ikony pogody nad prognozą
  (`show.weather_icons`).
- **Kolory według progów**, stałych albo z innej encji, np. temperatury zadanej
  termostatu lub limitu mocy.
- **Prognoza pogody** z encji `weather`: `forecast: hourly`, `daily` lub
  `twice_daily`, z temperaturą, opadami, wiatrem i innymi przez `attribute`.
- **Ceny dynamiczne i prognozy** z listy w atrybucie (`data_attribute`, np.
  `[raw_today, raw_tomorrow]` z Nord Pool), z wyróżnioną bieżącą godziną.
- **Linie, obszary, słupki, punkty i pasma min–maks** z historii albo ze
  statystyk długoterminowych, z `group_by`, `transform`, `data_generator`,
  `offset` (np. porównanie z wczoraj) i progami kolorów.
- **Wskaźnik** z gradientowym łukiem albo **pierścienie** dla kilku encji.
- **Wykres kołowy, pierścieniowy i różany** z sumą w środku.
- **Mapa ciepła godzina × dzień** i **kalendarz** dziennych wartości —
  statystyki wybierane same: zmiana dla liczników energii, średnia dla
  pomiarów.
- **Oś czasu stanów**: kto był w domu, światła, tryby pompy ciepła.
- **Sankey** (przepływ energii) i **radar**.
- **Korelacja**: jeden czujnik względem drugiego (np. moc pompy ciepła
  względem temperatury na zewnątrz), z linią trendu.
- **Histogram** i **czas w zakresie**: jak rozkładały się wartości i jaką
  część dnia CO₂ było dobre, średnie albo złe.
- **Róża wiatrów**: skąd i jak mocno wiało.
- **Treemap** i **sunburst**: dom → piętro → pokój, z resztą jako „Pozostałe”.
- Pulsujący ostatni punkt, poświata, gradienty, płynne animacje.
- Osobna oś dla każdej jednostki, bez konfiguracji.
- **Stosy** z sumą w dymku, także jako udziały w 100% (`stack_type: percent`):
  ile prądu poszło na pralkę, a ile na szafę rack, dzień po dniu.
- Zoom szczypaniem i Ctrl + kółkiem, suwak, zapis do obrazka, **tabela
  danych** i **pobieranie CSV** (`show.toolbox: true`).
- **Wspólny kursor i zoom** kart z tym samym `group`: najedź na jeden
  wykres, a pozostałe pokażą tę samą chwilę.
- **Porównanie** z wczoraj albo z zeszłym tygodniem jedną linijką
  (`compare: 1d`), ze zmianą w dymku i w nagłówku, liczoną do tej samej
  godziny. Można podać kilka okresów, a `1span` to okres tuż przed pokazanym.
- **Obliczenia między seriami** (`formula: energia * cena`): koszt, reszta
  domu, bilans. Zobacz [przykład](#obliczenia-między-seriami).
- **Statystyki okna** w nagłówku i jako linie na wykresie
  (`show.header_stats`, `show.chart_stats`): minimum, średnia, mediana,
  percentyle.
- **Średnia ważona czasem** (`time_avg`) i **przyrost liczników, które się
  zerują** (`increase`) w `group_by` i `aggregate`.
- **Średnia krocząca**, **linia trendu** i **percentyle** na każdej serii:
  `moving_average: 24h`, `trendline: true`, `percentiles: [10, 90]`.
- **Akcje** jak w kartach Home Assistant: `tap_action`, `hold_action`,
  `double_tap_action` na wartościach w nagłówku i na seriach w wykresie
  (np. przejście do panelu Energia albo przełączenie encji).
- **Przełączanie okresów** przyciskami albo z listy (dziś, tydzień, miesiąc,
  rok, ostatnie 7 dni) i **strzałki** wstecz i naprzód (`range_selector`).
  Preset `calendar` pokazuje dowolnie wybrane dni.
- **Wspólny okres** dla kart z tym samym `group` (`range_selector` z
  `shared: true`); karta bez `series` jest wtedy samym paskiem okresu.
- **Pokazywanie i ukrywanie serii** akcjami `isolate-series`, `toggle-series`,
  `show-series` i `hide-series`, także z innych kart.
- Na dashboardzie **Energia** wykres pokazuje okres wybrany w kalendarzu
  (`energy_date_selection: true`), ze statystykami godzinowymi, dziennymi
  albo miesięcznymi zależnie od jego długości.
- **Zacieniowane okresy** z innej encji (grzanie, tania energia) i **linie
  odniesienia** z wartości albo stanu encji, np. temperatury zadanej.
- Bez animacji i pulsowania, gdy system prosi o **ograniczenie ruchu**.
- Kolory z motywu Home Assistant, jasny i ciemny; liczby, daty i strefa
  czasowa jak w Twoim profilu; interfejs po polsku i w sześciu innych
  językach.
- **Szablony w edytorze nowej karty**: energia dziś i wczoraj, koszt, ceny prądu, fotowoltaika,
  komfort w pokoju, jakość powietrza, baterie, pogoda i inne, dobrane do Twoich encji. Znikają, gdy
  zmienisz coś w karcie, więc nie nadpiszą gotowej.
- **Edytor wizualny** dla wszystkich opcji, w zwijanych sekcjach: serie z
  kolorami, statystykami i akcjami, okno czasu, wybór okresu, nagłówek,
  wygląd, efekty, osie Y, znaczniki, interakcje. Zmienia w YAML tylko to, co
  zmienisz w formularzu.

## Instalacja

Potrzebny jest Home Assistant 2025.6 lub nowszy. W 2025.6 edytor wizualny
pokazuje serie jako YAML; od 2025.7 każda seria ma własny formularz.

Karta działa w przeglądarkach od 2022 roku: Chrome i Edge 93, Firefox 92,
Safari 15.4. Aplikacja Home Assistant na iPhonie i iPadzie rysuje silnikiem
Safari z systemu, więc potrzebuje iOS lub iPadOS 15.4; na Androidzie korzysta
z systemowego WebView, który aktualizuje Sklep Play. Starsze urządzenia, np.
iPad, który został na iOS 12, nie uruchomią karty.

### HACS (zalecane)

Karta jest w domyślnym sklepie [HACS](https://hacs.xyz), więc nie trzeba
ręcznie dodawać repozytorium.

1. W HACS wyszukaj **ECharts Card** albo kliknij przycisk **Otwórz w HACS**
   powyżej.
2. Otwórz kartę i kliknij **Pobierz**.
3. Odśwież przeglądarkę.

### Ręcznie

1. Pobierz `echarts-card.js` i `echarts-card-editor.js` (edytor wizualny,
   wczytywany tylko podczas edycji karty) z
   [ostatniego wydania](https://github.com/maciejparol/ha-echarts-card/releases/latest)
   do `config/www/`.
2. W **Ustawienia → Dashboardy → ⋮ → Zasoby** dodaj `/local/echarts-card.js`
   jako **moduł JavaScript**.
3. Odśwież przeglądarkę.

Każde wydanie jest budowane przez GitHub Actions z oznaczonego commita, z
poświadczeniem pochodzenia i SBOM. Sprawdzenie pobranego pliku:

```sh
gh attestation verify echarts-card.js --repo maciejparol/ha-echarts-card
```

## Szybki start

```yaml
type: custom:echarts-card
title: Moc w domu
graph_span: 24h
series:
  - entity: sensor.moc
    type: area
    show:
      extremas: true
  - entity: sensor.fotowoltaika_moc
    type: area
    color: "#F59E0B"
```

W nagłówku widać ostatnią wartość każdej serii i jej zmianę w oknie
wykresu; kliknięcie wartości, wycinka czy pierścienia otwiera encję. Linie
rosną na żywo, a okno przesuwa się z zegarem.

Przy wielu seriach `header: { mode: table }` daje każdej wiersz zamiast dużej
wartości, `mode: compact` ustawia nazwy i wartości obok siebie, a `size: small`
zmniejsza cały nagłówek.

## Rodzaje wykresów

| `chart_type`           | Pokazuje                                | Każda seria daje                                                                        |
| ---------------------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| `line` (domyślny)      | Wartości w czasie                       | Historię lub statystyki; `type`: `line`, `area`, `column`, `scatter`, `band`, `boxplot` |
| `donut`, `pie`, `rose` | Udziały w całości                       | Jedną wartość                                                                           |
| `gauge`                | Wskaźnik albo pierścienie               | Jedną wartość; `min`, `max`, `color_threshold`                                          |
| `radar`                | Wartości dookoła koła                   | Jedną wartość                                                                           |
| `heatmap`              | Wartość dla każdej godziny każdego dnia | Statystyki godzinowe; jedna seria                                                       |
| `calendar`             | Wartość dla każdego dnia                | Statystyki dzienne; jedna seria                                                         |
| `timeline`             | Stany jako kolorowe paski               | Historię stanów                                                                         |
| `sankey`               | Przepływy między węzłami                | Jedną wartość; `source` to węzeł, z którego płynie                                      |
| `xy`                   | Jedną wartość względem drugiej          | Statystyki godzinowe; pierwsza seria to oś X, reszta dostaje linię trendu               |
| `histogram`            | Jak często występowała każda wartość    | Historię; `bin_size` to szerokość słupka                                                |
| `time_in_range`        | Czas między progami                     | Historię; pasek dzielony przez `color_threshold` (z `name`)                             |
| `wind_rose`            | Skąd i jak mocno wiało                  | Historię; pierwsza seria to kierunek, druga prędkość                                    |
| `treemap`, `sunburst`  | Części części całości                   | Jedną wartość; `source` to grupa albo ścieżka grup, np. `[Piętro, Łazienka]`            |

„Jedna wartość” to bieżący stan albo `aggregate` z okna, np. `max` lub
`delta`.

### Przykłady

```yaml
# Wskaźnik z progami
type: custom:echarts-card
chart_type: gauge
series:
  - entity: sensor.procesor
    color_threshold:
      - { value: 0, color: "#10B981" }
      - { value: 60, color: "#F59E0B" }
      - { value: 85, color: "#EF4444" }
```

`min` i `max` mogą też brać wartość z encji: `max: input_number.limit` albo
`max: { entity: sensor.szczyt, transform: return x * 1.2; }`.

```yaml
# Energia w każdej godzinie tygodnia
type: custom:echarts-card
chart_type: heatmap
graph_span: 7d
span: { end: day }
series:
  - entity: sensor.energia
```

```yaml
# Kto był w domu
type: custom:echarts-card
chart_type: timeline
series:
  - entity: person.anna
  - entity: person.tomek
  - entity: climate.pompa_ciepla
    attribute: hvac_action
    state_colors: { heating: "#EF4444" }
```

```yaml
# Dokąd popłynęła dziś energia; bez przepływów poniżej 0,1 kWh
type: custom:echarts-card
chart_type: sankey
min_flow: 0.1
series:
  - { entity: sensor.siec_dzis, name: Dom, source: Sieć }
  - { entity: sensor.fotowoltaika_dzis, name: Dom, source: Fotowoltaika }
  - { entity: sensor.pompa_ciepla_dzis, name: Pompa ciepła, source: Dom }
  - { entity: sensor.samochod_dzis, name: Samochód, source: Dom }
```

Węzeł, przez który nic nie płynie, znika z wykresu, dopóki coś nie popłynie.
`min_flow` ukrywa też przepływy mniejsze niż podana wartość.

Z `energy_dashboard: true` karta sama bierze źródła i urządzenia z panelu
Energia, bez wpisywania `series`. Domyślnie pokazuje dzisiaj; inne okno
ustawisz przez `graph_span` i `span` albo przyciskami `range_selector`:

```yaml
type: custom:echarts-card
title: Energia
energy_dashboard: true
range_selector:
  presets: [today, this_week, this_month]
```

Ujemna wartość jest rysowana według wielkości, w tę samą stronę. Dla baterii,
której moc jest ujemna podczas ładowania, dodaj po serii na kierunek; ta z
zerem znika:

```yaml
series:
  - entity: sensor.bateria_moc
    name: Dom
    source: Bateria
    transform: return Math.max(x, 0);
  - entity: sensor.bateria_moc
    name: Bateria
    source: Dom
    transform: return Math.max(-x, 0);
```

```yaml
# Kiedy grzała pompa ciepła i jaka była temperatura zadana
type: custom:echarts-card
mark_areas:
  - entity: climate.pompa_ciepla
    attribute: hvac_action
    state: heating
    name: Grzanie
    color: "#EF4444"
mark_lines:
  - entity: climate.salon
    attribute: temperature
    name: Zadana
series:
  - entity: sensor.temperatura_salon
```

```yaml
# Dziś i wczoraj: wczoraj przerywaną linią, zmiana w nagłówku i w dymku
type: custom:echarts-card
span: { start: day }
series:
  - entity: sensor.moc
    name: Dziś
    type: area
    compare: { offset: 1d, name: Wczoraj }
```

### Obliczenia między seriami

Ile kosztowała każda godzina, z licznika energii i zmiennej ceny:

```yaml
type: custom:echarts-card
title: Koszt dziś
graph_span: 24h
span: { start: day }
series:
  - entity: sensor.energia
    id: energia
    statistics: { type: change, period: hour }
    show: { in_chart: false, in_header: false }
  - entity: sensor.cena_pradu
    id: cena
    show: { in_chart: false, in_header: false }
  - formula: energia * cena
    name: Koszt
    unit: PLN
    type: column
    aggregate: sum
```

Seriom, z których liczysz, nadaj `id` i użyj ich w `formula` innej serii.
Działają `+`, `-`, `*`, `/`, nawiasy, liczby oraz `min(a, b)`, `max(a, b)` i
`abs(a)`. Cena jest uśredniana w każdej godzinie według tego, jak długo
obowiązywała.

Koszt licz z energii godzinowej, a do dni sumuj przez
`group_by: { func: sum, duration: 1d }` na formule. `range_selector` przy
tygodniu i miesiącu sam przechodzi na dane dzienne; `adapt_period: false`
zostawia w nim godziny.

Szczegóły są w [README.md](README.md#calculations-between-series).

### Przełączanie okresów

```yaml
type: custom:echarts-card
title: Zużycie energii
range_selector:
  navigation: true
  presets:
    - today
    - name: this_week
      range_label: Tydzień {W}, {YYYY}
    - name: this_month
      range_label: "{MMMM YYYY}"
    - name: this_year
      range_label: Rok {YYYY}
series:
  - entity: sensor.energia
    type: column
    statistics: { type: change }
```

`range_label` to tekst między strzałkami: „Tydzień 49, 2026”. To, co w
klamrach, zamienia się w datę początku okresu, a reszta zostaje tak, jak ją
napiszesz. W klamrach działają m.in. `YYYY` (rok), `MMMM` (nazwa miesiąca),
`D` (dzień), `W` (tydzień) i `Q` (kwartał). Tekst, który zaczyna się od klamry,
weź w cudzysłów: `"{YYYY}"`.

Strzałki mają też swoje opcje: `step` to długość kroku, `show_range: false`
ukrywa tekst między nimi, a `max` to liczba kroków, o które można wyjść w
przyszłość. Zostają na miejscu, gdy `navigation` jest wyłączone:

```yaml
range_selector:
  navigation: true
  step: 1d
  show_range: false
  presets: [last_24h, last_7d]
```

Wszystkie symbole i pozostałe opcje są w
[README.md](README.md#switching-periods).

### Przesuwanie przycisków narzędzi

Przyciski z `show.toolbox` są nad wykresem, po prawej. Przesuwa je
`echarts_options`, które przyjmuje każdą
[opcję ECharts](https://echarts.apache.org/en/option.html). Pod wykresem, z
miejscem dla nich:

```yaml
show: { toolbox: true }
echarts_options:
  toolbox: { top: auto, bottom: 0 }
  grid: { top: 12, bottom: 52 }
```

Po lewej: `toolbox: { left: 0, right: auto }`.

## Przesiadka z apexcharts-card

ECharts Card to alternatywa dla
[apexcharts-card](https://github.com/RomRider/apexcharts-card), zbudowana
osobno na innej bibliotece wykresów. Wiele opcji nazywa się tak samo, więc
konfigurację można przenieść: zmień typ na `custom:echarts-card`, a
`apex_config` na `echarts_options` (z
[nazwami opcji ECharts](https://echarts.apache.org/en/option.html)).
`graph_span`, `span`, `series` z `group_by`, `statistics`, `transform`,
`offset`, `yaxis` z `~` i `|+N|` oraz `header` działają tak samo. Nazwy
pozostałych opcji i to, co nie ma tu odpowiednika, są w
[tabeli w README.md](README.md#moving-from-apexcharts-card), a opcje, których
karta nie zna, wskaże [sprawdzanie konfiguracji](#sprawdzanie-konfiguracji).

## Sprawdzanie konfiguracji

Podczas edycji karty, w edytorze wizualnym i w YAML, podgląd wypisuje pod
wykresem opcje, których nie ma, i niedozwolone wartości.

Całe pliki sprawdza osobne narzędzie: `bin/echarts-card-check.mjs` znajduje
każdą kartę `custom:echarts-card` w plikach YAML i JSON i sprawdza ją tak, jak
czyta ją karta. Zgłasza:

- opcje, których nie ma, z podpowiedzią, o którą chodziło;
- niedozwolone wartości;
- źle zapisane czasy, identyfikatory encji i akcje;
- JavaScript, który się nie kompiluje;
- `yaxis_id`, którego nie ma żadna oś;
- opcje innych kart, które tutaj nazywają się inaczej.

To jeden plik, który potrzebuje tylko Node.js 20 lub nowszego:

```sh
curl -fsSLO https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/bin/echarts-card-check.mjs
node echarts-card-check.mjs config/dashboards
```

Przyjmuje pliki i foldery. Z `--json` wypisuje problemy jako JSON. Kończy się
kodem 1, gdy znajdzie problem. Akceptuje to, co inne narzędzia uzupełniają
później:

- szablony decluttering-card (`[[nazwa]]`) i config-template-card (`${…}`);
- `!include` i `!secret` z Home Assistant;
- fragmenty dołączane przez `<<:` albo powtarzane przez `*`;
- serie, które wstawia auto-entities.

Dashboardy z edytora w przeglądarce leżą w `.storage/lovelace*`; żeby je
sprawdzić, podaj te pliki z nazwy.

**Z [pre-commit](https://pre-commit.com/)** sprawdzany jest każdy commit:

```yaml
repos:
  - repo: https://github.com/maciejparol/ha-echarts-card
    rev: v0.15.0
    hooks:
      - id: echarts-card-check
```

**W VS Code** rozszerzenie
[YAML](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml)
razem ze [schematem JSON](https://maciejparol.github.io/ha-echarts-card/echarts-card.schema.json)
podpowiada i opisuje każdą opcję oraz podkreśla błędy, tylko w kartach tego
typu. Ustawienia są w
[README.md](README.md#checking-configurations).

**Dla asystentów AI**
[llms.txt](https://maciejparol.github.io/ha-echarts-card/llms.txt) i
[pełna dokumentacja](https://maciejparol.github.io/ha-echarts-card/llms-full.txt)
dają modelowi językowemu każdą opcję, rodzaj wykresu i przepis, więc
konfiguracje, które pisze, działają.

## Najczęstsze pytania

**Wykres jest pusty.** Encja musi mieć historię w oknie wykresu (sprawdź
**Historię**). Statystyki, mapy ciepła i kalendarze wymagają `state_class`.
Encję, która nie istnieje, karta wymienia z nazwy.

**Brakuje jednej serii.** Powód jest pod wykresem: jej encja nie istnieje albo
nie udało się jej wczytać lub policzyć. Pozostałe serie są rysowane bez niej, a
o to, co się nie wczytało, karta pyta ponownie co minutę.

**Dane starsze niż trzyma rekorder?** Tak. Wykres liniowy sam zaczyna się od
statystyk długoterminowych tam, gdzie nie sięga historia; encja musi mieć
`state_class`. Starsza część to średnie godzinowe (dzienne, gdy okno jest
dłuższe niż 100 dni), więc krótkich szczytów w niej nie widać. Wyłącza to
`history_only: true`.

**Czy to ciężkie?** Około 360 KiB po kompresji, ze wszystkimi rodzajami
wykresów. Edytor wizualny to osobny plik, wczytywany tylko podczas edycji. Karty niżej na stronie wczytują dane od razu, ale są
rysowane dopiero, gdy zbliżają się do widoku. Historia jest wczytywana raz, a potem uzupełniana stanami, które
Home Assistant i tak wysyła do przeglądarki; przy ponownym wczytaniu karta
prosi tylko o to, co nowe. Długie linie są rysowane z pierwszego,
ostatniego, najniższego i najwyższego odczytu pod każdym pikselem ekranu:
tydzień odczytów co sekundę wygląda tak jak ze wszystkimi, z każdym
szczytem, i rysuje się na nowo w około 25 ms. Przy otwieraniu karty
linie rysują się raz, a potem są odsłaniane od lewej do prawej. Puls ma
własną warstwę, więc wykres w spoczynku prawie nic nie kosztuje.

**Czy włączyć `effects.live_animation`?** Z tą opcją linie, słupki i wskaźniki płynnie
przechodzą do każdej nowej wartości przez około pół sekundy, a bez niej
(domyślnie) od razu ją pokazują. Widać to głównie przy nagłym skoku wartości
i na słupku, który jeszcze rośnie. Każda klatka to rysowanie wykresu od nowa:
12 kart z dobą odczytów co minutę zajmuje bez karty graficznej około 550 ms
procesora na aktualizację zamiast 45 ms. Na tabletach ściennych i przy wielu
kartach lepiej zostawić ją wyłączoną. Animacja przy otwieraniu karty, puls
i donuty od niej nie zależą.

**Jak dostać liczby z wykresu?** Włącz `show.toolbox`. Przycisk tabeli
pokazuje wszystkie wartości z okna, od najnowszych, w Twoim języku i
jednostkach; Escape ją zamyka. Przycisk CSV pobiera je wszystkie, kolumna
na serię, z czasem w ISO 8601 (UTC) i zwykłymi liczbami, gotowe do arkusza.
Zacieniowane okresy i to, co rysowane jest na wierzchu, np. średnie
kroczące, są pominięte.

**Jakie języki?** Teksty karty i edytor wizualny są po angielsku, polsku,
niemiecku, hiszpańsku, francusku, włosku i niderlandzku, według Twojego
profilu; w innych językach karta mówi po angielsku. Nazwy, stany, liczby i
daty pochodzą z Home Assistant, w każdym jego języku. Nowy język to jeden
plik: zobacz [CONTRIBUTING.md](CONTRIBUTING.md#translations).

**Która wersja?** Konsola przeglądarki pokazuje `ECHARTS-CARD` z numerem.

## Współpraca

Pomysły, zgłoszenia i pull requesty są mile widziane; zobacz
[CONTRIBUTING.md](CONTRIBUTING.md). Każdy pull request jest porównywany,
karta po karcie, ze zrzutami ekranu dema, więc zmianę wyglądu wykresu widać
w przeglądzie. Licencja [MIT](LICENSE); Apache ECharts jest na licencji
Apache 2.0.
