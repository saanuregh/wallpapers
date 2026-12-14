"use strict";
// The kitty's coats. A coat names only what makes it different; everything else follows from its
// body colour. The order here is the order of the "Kitty" setting in LivelyProperties.json.
//
//   body, belly     the main fur and the paler underside
//   marking         tabby stripes, drawn when `stripes` is true
//   eye             the iris
//   ear, tail, tailTip, sock, muzzle   parts that differ from the body or belly
//   point           darker lower legs, as on a Siamese
//   patches         extra blobs of colour: on the body as [along the spine 0-1, up from the spine
//                   in body radii, width, height, colour], on the head as [x, y, width, height,
//                   colour] from the middle of the face, and one colour for the haunch
//   whisker         whisker colour on a dark background, for coats where pale would not show
//   shape           how the build differs from the plain kitty; see PLAIN_SHAPE
const Coats = (() => {
  const { mix } = Colour;
  const CHARCOAL = "#4B4A57";
  const ORANGE = "#E59A4E";
  const SEAL = "#6B4B3A";
  const WHITE = "#FFFFFF";

  // The plain build. A coat's `shape` overrides any of these.
  const PLAIN_SHAPE = {
    // Tail thickness and length, as a share of the plain tail; a bushy tail swells in the middle.
    tailWidth: 1,
    tailLength: 1,
    bushyTail: false,
    // Ear height as a share of the plain ear; folded ears tip forward; tufts add a point of fur.
    earHeight: 1,
    foldedEars: false,
    earTufts: false,
    // How far the cheek fluff sticks out, and how broad the body is, as shares of the plain ones.
    cheekFluff: 1,
    bodyWidth: 1,
  };

  const COATS = [
    { name: "Cream tabby", body: "#F6EFE6", marking: "#E3A46E", eye: "#7FE3B4", stripes: true },
    {
      name: "Ginger tabby",
      body: "#E8A45C",
      marking: "#A9541A",
      belly: "#FCE8D2",
      eye: "#8FD36B",
      stripes: true,
      shape: { cheekFluff: 1.35, tailWidth: 1.2 },
    },
    {
      name: "Grey tabby",
      body: "#A9AFBC",
      marking: "#5F6675",
      belly: "#E9ECF2",
      eye: "#F2C744",
      stripes: true,
      shape: { bushyTail: true, tailWidth: 1.25, earTufts: true, cheekFluff: 1.3 },
    },
    {
      name: "Black",
      body: CHARCOAL,
      belly: "#5B5A68",
      eye: "#FFD23F",
      whisker: "#B9B8C6",
      shape: { tailWidth: 0.85, tailLength: 1.15, bodyWidth: 0.94 },
    },
    {
      name: "Tuxedo",
      body: CHARCOAL,
      belly: WHITE,
      eye: "#9BE36B",
      tailTip: WHITE,
      patches: { body: [[0.92, -0.45, 3.4, 3.2, WHITE]], head: [], haunch: null },
    },
    {
      name: "White",
      body: "#FAFAFF",
      belly: WHITE,
      eye: "#6FC3FF",
      shape: { bushyTail: true, tailWidth: 1.35, cheekFluff: 1.5, bodyWidth: 1.06 },
    },
    {
      name: "Calico",
      body: "#FBF7F0",
      belly: WHITE,
      eye: "#F2C744",
      tail: ORANGE,
      tailTip: CHARCOAL,
      patches: {
        body: [
          [0.2, 0.5, 4.2, 3, ORANGE],
          [0.72, 0.6, 3.6, 2.8, CHARCOAL],
        ],
        head: [
          [-3.6, 3.4, 4, 3.4, ORANGE],
          [4.4, 3.8, 3.4, 3, CHARCOAL],
        ],
        haunch: ORANGE,
      },
      shape: { tailLength: 0.32, tailWidth: 1.35 },
    },
    {
      name: "Siamese",
      body: "#F3E7D3",
      belly: "#FBF4E8",
      eye: "#5FB8FF",
      point: SEAL,
      ear: SEAL,
      tail: SEAL,
      tailTip: SEAL,
      sock: SEAL,
      muzzle: "#7E5C49",
      whisker: "#E8DCC8",
      patches: { body: [], head: [[0, -1.3, 4.6, 3.9, SEAL]], haunch: null },
      shape: { earHeight: 1.2, tailWidth: 0.8, tailLength: 1.1, cheekFluff: 0.6, bodyWidth: 0.9 },
    },
    {
      name: "Blue-grey",
      body: "#8FA0B8",
      belly: "#B4C1D4",
      eye: "#9BE36B",
      shape: { foldedEars: true, cheekFluff: 1.25, bodyWidth: 1.05 },
    },
  ];

  // Every colour the kitty is drawn with, for the coat at `index`. Parts on the kitty's far side
  // lean towards `shade`, and pale whiskers are used when `paleWhiskers` is true. `ink`
  // is the colour for dark lines.
  function colours(index, shade, ink, paleWhiskers) {
    const coat = COATS[index] || COATS[0];
    const belly = coat.belly || mix(coat.body, WHITE, 0.7);
    const sock = coat.sock || belly;
    const paleWhisker = coat.whisker || mix(belly, WHITE, 0.3);
    return {
      body: coat.body,
      far: mix(coat.body, shade, 0.3),
      belly,
      marking: coat.marking || coat.body,
      stripes: Boolean(coat.stripes),
      line: mix(coat.body, ink, 0.6),
      eye: coat.eye,
      ear: coat.ear || coat.body,
      tail: coat.tail || coat.body,
      tailTip: coat.tailTip || belly,
      sock,
      sockFar: mix(sock, shade, 0.3),
      muzzle: coat.muzzle || belly,
      point: coat.point || null,
      pointFar: coat.point ? mix(coat.point, shade, 0.3) : null,
      patches: coat.patches || null,
      whisker: paleWhiskers ? paleWhisker : mix(coat.body, ink, 0.6),
    };
  }

  function shape(index) {
    return { ...PLAIN_SHAPE, ...(COATS[index] || COATS[0]).shape };
  }

  return { names: COATS.map((coat) => coat.name), colours, shape };
})();
