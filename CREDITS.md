# Acknowledgements

Grocery List is built on the work of these open-source projects.

- **React Native** `0.88.2` (MIT): https://reactnative.dev/
- **Expo** `58.1.4` (MIT): https://github.com/expo/expo/tree/main/packages/expo
- **Expo Asset** `58.0.21` (MIT): https://docs.expo.dev/versions/v58.0.0/sdk/asset/
- **React Navigation** `7.5.4` (MIT): https://reactnavigation.org
- **Zustand** `5.1.0` (MIT): https://github.com/pmndrs/zustand
- **Expo SQLite** `58.0.19` (MIT): https://docs.expo.dev/versions/latest/sdk/sqlite/
- **Reanimated** `4.7.1` (MIT): https://docs.swmansion.com/react-native-reanimated
- **React Native Draggable FlatList** `4.0.3` (MIT): https://github.com/computerjazz/react-native-draggable-flatlist
- **react-native-svg** `15.16.0` (MIT): https://github.com/react-native-community/react-native-svg
- **react-native-qrcode-svg** `6.3.59` (MIT): https://github.com/Expensify/react-native-qrcode-svg#readme
- **Expo Camera** `58.0.15` (MIT): https://docs.expo.dev/versions/latest/sdk/camera/
- **Expo ImageManipulator** `58.0.16` (MIT): https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/
- **Expo Localization** `58.0.5` (MIT): https://docs.expo.dev/versions/v58.0.0/sdk/localization/
- **rtl-detect** `1.1.2` (BSD-3-Clause): https://github.com/shadiabuhilal/rtl-detect
- **Noble Curves** `2.5.1` (MIT): https://paulmillr.com/noble/
- **Noble Hashes** `2.5.1` (MIT): https://paulmillr.com/noble/
- **TweetNaCl.js** `1.0.3` (Unlicense): https://tweetnacl.js.org
- **Lucide** `1.94.0` (ISC): https://lucide.dev
- **IBM Plex** (OFL 1.1): https://www.ibm.com/plex/

Full license texts live in each project's repository.

## Luxembourgish shopping catalog

The suggestion catalog derives from the **Lëtzebuerger Online Dictionnaire (LOD)**
linguistic data, published by the Zentrum fir d'Lëtzebuerger Sprooch under
**CC0-1.0**. [Source dataset](https://data.public.lu/fr/datasets/letzebuerger-online-dictionnaire-lod-linguistesch-daten/).
The app uses a reviewed selection of shopping meanings and aliases, rather than
the complete dictionary. Source references, checksum, and generation instructions
are in [scripts/lod](scripts/lod/README.md).

## Development spelling review

Luxembourgish wording is checked locally with **Hunspell** and the
[Spellchecker.lu dictionary](https://github.com/spellchecker-lu/dictionary-lb-lu).
The dictionary is copyright Michel Weimerskirch (2008–2015) and Michel Weimerskirch,
Sandra Souza Morais (2016–2023), licensed under **EUPL 1.1**. Its license is downloaded
alongside the pinned dictionary into ignored `tmp/`. It is not redistributed in the
application. Version, checksums, exceptions and workflow: [scripts/language](scripts/language/README.md).
