"use strict";
// The kitty's poses and how a pose is drawn. A pose is a flat set of numbers in kitty units: the
// kitty faces +x, y points up, and the origin is the floor under its middle. Angles for the tail
// are in degrees, 0 pointing forward and 90 up.
const Cat = (() => {
  const POSES = {
    stand: {
      hipX: -5.5,
      hipY: 8,
      shoulderX: 5.5,
      shoulderY: 8.3,
      bodyRadius: 4.6,
      headX: 9.6,
      headY: 13.2,
      tilt: 0,
      frontNearX: 6.2,
      frontNearY: 0,
      frontFarX: 4.6,
      frontFarY: 0,
      hindNearX: -5,
      hindNearY: 0,
      hindFarX: -6.6,
      hindFarY: 0,
      haunch: 0,
      tailAngle: 150,
      tailBend: -75,
      tailWag: 6,
      eye: 1,
      happy: 0,
      ear: 0,
      pitch: 0,
      pupil: 0.6,
    },
    sit: {
      hipX: -3.6,
      hipY: 4.7,
      shoulderX: 1.2,
      shoulderY: 11.2,
      bodyRadius: 4.5,
      headX: 3.4,
      headY: 17,
      tilt: 0,
      frontNearX: 4,
      frontNearY: 0,
      frontFarX: 2.6,
      frontFarY: 0,
      hindNearX: 0.8,
      hindNearY: 0,
      hindFarX: -0.4,
      hindFarY: 0,
      haunch: 1,
      tailAngle: 180,
      tailBend: -40,
      tailWag: 14,
      eye: 1,
      happy: 0,
      ear: 0,
      pitch: 0,
      pupil: 0.6,
    },
    lie: {
      hipX: -5,
      hipY: 4,
      shoulderX: 4.6,
      shoulderY: 4.1,
      bodyRadius: 4,
      headX: 8.6,
      headY: 5.9,
      tilt: 0,
      frontNearX: 10.5,
      frontNearY: 0,
      frontFarX: 9.3,
      frontFarY: 0,
      hindNearX: -2.5,
      hindNearY: 0,
      hindFarX: -3.6,
      hindFarY: 0,
      haunch: 0,
      tailAngle: 182,
      tailBend: -20,
      tailWag: 3,
      eye: 0,
      happy: 0,
      ear: 0,
      pitch: 0,
      pupil: 0.4,
    },
    crouch: {
      hipX: -5.5,
      hipY: 7.8,
      shoulderX: 5.5,
      shoulderY: 4.9,
      bodyRadius: 4.3,
      headX: 10.2,
      headY: 7.4,
      tilt: 0,
      frontNearX: 8.6,
      frontNearY: 0,
      frontFarX: 7.2,
      frontFarY: 0,
      hindNearX: -5.4,
      hindNearY: 0,
      hindFarX: -6.8,
      hindFarY: 0,
      haunch: 0,
      tailAngle: 172,
      tailBend: 12,
      tailWag: 22,
      eye: 1,
      happy: 0,
      ear: 0.5,
      pitch: 0,
      pupil: 1,
    },
    bow: {
      hipX: -5,
      hipY: 9.6,
      shoulderX: 5.6,
      shoulderY: 4.4,
      bodyRadius: 4.4,
      headX: 10,
      headY: 6.6,
      tilt: 0,
      frontNearX: 12,
      frontNearY: 0,
      frontFarX: 10.6,
      frontFarY: 0,
      hindNearX: -4.6,
      hindNearY: 0,
      hindFarX: -6,
      hindFarY: 0,
      haunch: 0,
      tailAngle: 120,
      tailBend: -60,
      tailWag: 5,
      eye: 0,
      happy: 1,
      ear: 0,
      pitch: 0,
      pupil: 0.5,
    },
    air: {
      hipX: -6,
      hipY: 8,
      shoulderX: 6,
      shoulderY: 8.6,
      bodyRadius: 4.3,
      headX: 10.4,
      headY: 12.6,
      tilt: 0,
      frontNearX: 15.5,
      frontNearY: 5,
      frontFarX: 14,
      frontFarY: 3.6,
      hindNearX: -10,
      hindNearY: 5,
      hindFarX: -11,
      hindFarY: 6.2,
      haunch: 0,
      tailAngle: 175,
      tailBend: 25,
      tailWag: 4,
      eye: 1,
      happy: 0,
      ear: 0.3,
      pitch: 0,
      pupil: 1,
    },
  };

  // Width of the background-coloured gap drawn around each part, which separates overlapping
  // parts of the same colour.
  const GAP = 0.75;
  const LEG_WIDTH = 3;
  const TAIL_LINKS = 20;
  const TAIL_LINK_LENGTH = 0.68;
  const PITCH_CENTRE_Y = 8;
  const THINNEST_TURN = 0.12;
  const BREATH_DEPTH = 0.12;

  function pose(name, changes) {
    return Object.assign({}, POSES[name], changes);
  }

  // A pose mid-stride. Each paw swings forward in the air and slides back on the floor.
  function gait(phase, running) {
    const stride = running ? 5.5 : 2.6;
    const lift = running ? 2.8 : 1.5;
    const paw = (offset) => [
      -Math.cos(phase + offset) * stride,
      Math.max(0, Math.sin(phase + offset)) * lift,
    ];
    const offsets = running ? [0, 0.5, 2.8, 3.3] : [0, Math.PI, Math.PI, 0];
    const [frontNear, frontFar, hindNear, hindFar] = offsets.map(paw);
    const base = POSES.stand;
    const bob = running ? 0.9 * Math.sin(phase + 1) : 0.3 * Math.sin(2 * phase);
    return pose("stand", {
      hipY: base.hipY + bob,
      shoulderY: base.shoulderY + bob,
      headY: base.headY + bob,
      frontNearX: base.frontNearX + frontNear[0],
      frontNearY: frontNear[1],
      frontFarX: base.frontFarX + frontFar[0],
      frontFarY: frontFar[1],
      hindNearX: base.hindNearX + hindNear[0],
      hindNearY: hindNear[1],
      hindFarX: base.hindFarX + hindFar[0],
      hindFarY: hindFar[1],
      pitch: running ? 0.1 * Math.sin(phase) : 0,
      tailAngle: running ? 168 : 150,
      tailBend: running ? -15 : -75,
      ear: running ? 0.35 : 0,
      pupil: running ? 1 : 0.6,
    });
  }

  function approach(current, target, amount) {
    for (const key in target) current[key] += (target[key] - current[key]) * amount;
  }

  function capsule(ctx, x1, y1, x2, y2, width, fill, ground) {
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    if (ground) {
      ctx.strokeStyle = ground;
      ctx.lineWidth = width + 2 * GAP;
      ctx.stroke();
    }
    ctx.strokeStyle = fill;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function oval(ctx, x, y, radiusX, radiusY, fill, ground) {
    if (ground) {
      ctx.fillStyle = ground;
      ctx.beginPath();
      ctx.ellipse(x, y, radiusX + GAP, radiusY + GAP, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, 0, 0, 2 * Math.PI);
    ctx.fill();
  }

  function line(ctx, points, width, colour) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }

  function shape(ctx, points, fill, ground) {
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    if (ground) {
      ctx.strokeStyle = ground;
      ctx.lineWidth = 2 * GAP;
      ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.fill();
  }

  // A leg with a sock, toe lines, and for a tabby two bands on the near side.
  function leg(ctx, jointX, jointY, pawX, pawY, colours, near) {
    const fill = near ? colours.body : colours.far;
    const ankleY = pawY + 1.4;
    capsule(ctx, jointX, jointY, pawX, ankleY, LEG_WIDTH, fill, colours.outline);
    const length = Math.hypot(pawX - jointX, ankleY - jointY);
    if (colours.point) {
      const kneeX = jointX + (pawX - jointX) * 0.5;
      const kneeY = jointY + (ankleY - jointY) * 0.5;
      capsule(
        ctx,
        kneeX,
        kneeY,
        pawX,
        ankleY,
        LEG_WIDTH,
        near ? colours.point : colours.pointFar,
        null,
      );
    }
    if (colours.stripes && near && length > 4) {
      const acrossX = ((ankleY - jointY) / length) * LEG_WIDTH * 0.42;
      const acrossY = (-(pawX - jointX) / length) * LEG_WIDTH * 0.42;
      for (const along of [0.45, 0.68]) {
        const x = jointX + (pawX - jointX) * along;
        const y = jointY + (ankleY - jointY) * along;
        line(ctx, [x - acrossX, y - acrossY, x + acrossX, y + acrossY], 0.8, colours.marking);
      }
    }
    oval(ctx, pawX + 0.6, pawY + 1.3, 1.95, 1.35, near ? colours.sock : colours.sockFar, null);
    if (near) {
      line(ctx, [pawX + 0.9, pawY + 0.5, pawX + 0.9, pawY + 1.2], 0.35, colours.line);
      line(ctx, [pawX + 1.7, pawY + 0.6, pawX + 1.7, pawY + 1.2], 0.35, colours.line);
    }
  }

  // A tapering tail with its own tip colour, and rings for a tabby.
  function tail(ctx, p, time, colours, floorY) {
    const links = [];
    let x = p.hipX - p.bodyRadius * 0.75;
    let y = p.hipY + 0.5;
    const build = colours.shape;
    const linkCount = Math.max(3, Math.round(TAIL_LINKS * build.tailLength));
    for (let i = 0; i <= linkCount; i++) {
      const along = i / linkCount;
      const wag = p.tailWag * Math.sin(time * 5 - along * 6.3) * along;
      const angle = ((p.tailAngle + p.tailBend * along + wag) * Math.PI) / 180;
      const swell = build.bushyTail ? 1 + 0.45 * Math.sin(Math.PI * Math.min(1, along * 1.15)) : 1;
      const radius = (1.95 - 0.6 * along * along) * build.tailWidth * swell;
      links.push([x, Math.max(y, floorY + radius), radius]);
      x += Math.cos(angle) * TAIL_LINK_LENGTH;
      y += Math.sin(angle) * TAIL_LINK_LENGTH;
    }
    for (const [linkX, linkY, radius] of links)
      oval(ctx, linkX, linkY, radius + GAP, radius + GAP, colours.outline, null);
    const tipLinks = Math.min(4, Math.floor(linkCount / 3));
    links.forEach(([linkX, linkY, radius], i) => {
      const ringed = colours.stripes && i > 3 && i % 6 < 3;
      const fill =
        i > linkCount - tipLinks ? colours.tailTip : ringed ? colours.marking : colours.tail;
      oval(ctx, linkX, linkY, radius, radius, fill, null);
    });
    if (colours.magic)
      twinkle(
        ctx,
        links[linkCount][0],
        links[linkCount][1],
        2.1 + 0.7 * Math.sin(time * 6),
        colours,
      );
  }

  // A four-pointed star, such as the one that glows at the tip of a magical kitty's tail.
  function twinkle(ctx, x, y, size, colours) {
    ctx.globalAlpha = 0.9;
    line(ctx, [x - size, y, x + size, y], 0.7, colours.star);
    line(ctx, [x, y - size, x, y + size], 0.7, colours.star);
    ctx.globalAlpha = 1;
    oval(ctx, x, y, 0.7, 0.7, "#ffffff", null);
  }

  // One wing panel: a teardrop from the root at the origin out along `angle`.
  function petal(ctx, angle, length, width, fill, colours) {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(length * 0.25, width, length * 0.95, width * 0.9, length, 0);
    ctx.bezierCurveTo(length * 0.9, -width * 0.55, length * 0.3, -width * 0.45, 0, 0);
    ctx.lineJoin = "round";
    ctx.strokeStyle = colours.outline;
    ctx.lineWidth = GAP;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();
    line(ctx, [length * 0.15, 0, length * 0.8, width * 0.15], 0.35, colours.wingVein);
    oval(ctx, length * 0.72, width * 0.35, 0.45, 0.45, "#ffffff", null);
    ctx.restore();
  }

  // A pair of fairy wings on the back, fluttering fast in the air and idly on the ground.
  function wings(ctx, p, airborne, colours, time) {
    const spineX = p.shoulderX - p.hipX;
    const spineY = p.shoulderY - p.hipY;
    const length = Math.hypot(spineX, spineY) || 1;
    const lift = p.bodyRadius * 0.7;
    const flutter = airborne ? 0.45 * Math.sin(time * 30) : 0.12 * Math.sin(time * 2.4);
    ctx.save();
    ctx.translate(
      p.hipX + spineX * 0.42 - (spineY / length) * lift,
      p.hipY + spineY * 0.42 + (spineX / length) * lift,
    );
    ctx.rotate(Math.atan2(spineY, spineX));
    // The far wing, then the near one; each has a tall upper panel and a small lower one.
    for (const [angle, fill, alpha] of [
      [2.3 - flutter, colours.wingFar, 0.8],
      [1.85 + flutter, colours.wing, 0.95],
    ]) {
      ctx.globalAlpha = alpha;
      petal(ctx, angle + 0.9, 6, 2.6, fill, colours);
      petal(ctx, angle, 10.5, 4, fill, colours);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // A wizard's hat with a bent tip that sways, a band and a star. Drawn in the head's own space.
  function hat(ctx, colours, time) {
    const sway = 0.5 * Math.sin(time * 1.8);
    shape(
      ctx,
      [-4.2, 4.4, 4.2, 4.4, 2.4 + sway, 10.4, 5 + 2 * sway, 15, -0.2 + sway, 10.8],
      colours.hat,
      colours.outline,
    );
    capsule(ctx, -6.6, 4.5, 6.6, 4.5, 1.6, colours.hat, colours.outline);
    line(ctx, [-3.8, 6, 3.8, 6], 1.1, colours.accent);
    oval(ctx, 0.4 + 0.3 * sway, 8.4, 0.9, 0.9, colours.bell, null);
  }

  function body(ctx, p, radius, colours) {
    const spineX = p.shoulderX - p.hipX;
    const spineY = p.shoulderY - p.hipY;
    const length = Math.hypot(spineX, spineY) || 1;
    const upX = -spineY / length;
    const upY = spineX / length;
    capsule(
      ctx,
      p.hipX,
      p.hipY,
      p.shoulderX,
      p.shoulderY,
      2 * radius,
      colours.body,
      colours.outline,
    );
    // A paler belly along the underside.
    const drop = radius * 0.5;
    capsule(
      ctx,
      p.hipX + spineX * 0.12 - upX * drop,
      p.hipY + spineY * 0.12 - upY * drop,
      p.hipX + spineX * 0.95 - upX * drop,
      p.hipY + spineY * 0.95 - upY * drop,
      radius * 0.85,
      colours.belly,
      null,
    );
    if (colours.patches) {
      const angle = Math.atan2(spineY, spineX);
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.hipX, p.hipY, radius, angle + Math.PI / 2, angle + 1.5 * Math.PI);
      ctx.arc(p.shoulderX, p.shoulderY, radius, angle - Math.PI / 2, angle + Math.PI / 2);
      ctx.closePath();
      ctx.clip();
      for (const [along, up, width, height, fill] of colours.patches.body) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.ellipse(
          p.hipX + spineX * along + upX * up * radius,
          p.hipY + spineY * along + upY * up * radius,
          width,
          height,
          angle,
          0,
          2 * Math.PI,
        );
        ctx.fill();
      }
      ctx.restore();
    }
    // Tabby stripes tapering down from the spine.
    for (const along of colours.stripes ? [0.08, 0.32, 0.56, 0.8] : []) {
      const x = p.hipX + spineX * along + upX * (radius - 0.3);
      const y = p.hipY + spineY * along + upY * (radius - 0.3);
      const alongX = (spineX / length) * 0.75;
      const alongY = (spineY / length) * 0.75;
      shape(
        ctx,
        [x - alongX, y - alongY, x + alongX, y + alongY, x - upX * 3.4, y - upY * 3.4],
        colours.marking,
        null,
      );
    }
  }

  // A collar with a bell, where the neck meets the chest.
  function collar(ctx, p, colours) {
    const neckX = p.headX - p.shoulderX;
    const neckY = p.headY - p.shoulderY;
    const length = Math.hypot(neckX, neckY) || 1;
    const x = p.shoulderX + neckX * 0.3;
    const y = p.shoulderY + neckY * 0.3;
    let acrossX = neckY / length;
    let acrossY = -neckX / length;
    if (acrossX < 0) {
      acrossX = -acrossX;
      acrossY = -acrossY;
    }
    const half = p.bodyRadius * 0.85;
    line(
      ctx,
      [x - acrossX * half, y - acrossY * half, x + acrossX * half, y + acrossY * half],
      1.2,
      colours.accent,
    );
    oval(
      ctx,
      x + acrossX * (half - 0.4),
      y + acrossY * (half - 0.4) - 0.5,
      0.85,
      0.85,
      colours.bell,
      null,
    );
  }

  function ear(ctx, side, flat, colours) {
    const build = colours.shape;
    if (build.foldedEars) {
      // A folded ear is a short flap tipped forward over the brow, with a crease across it.
      const tipX = side * (4.4 + 1.2 * flat);
      const tipY = 6.3 - 0.8 * flat;
      shape(
        ctx,
        [side * 6.4, 2.2, side * 6.3, 6.6, tipX, tipY, side * 1.6, 5.2],
        colours.ear,
        colours.outline,
      );
      line(ctx, [side * 6, 5.6, side * 3, 6.1], 0.5, colours.line);
      return;
    }
    const tipX = side * (5.7 + 1.4 * flat);
    const tipY = 5 + (5.8 - 3 * flat) * build.earHeight;
    shape(ctx, [side * 6.5, 1, tipX, tipY, side * 0.7, 5], colours.ear, colours.outline);
    shape(
      ctx,
      [side * 5.6, 4, side * (Math.abs(tipX) - 0.4), tipY - 2.2, side * 2.6, 5.4],
      colours.accent,
      null,
    );
    // A tuft of pale fur at the base of the ear.
    line(ctx, [side * 4.6, 4.6, side * 4.2, 6.2], 0.6, colours.belly);
    if (build.earTufts) line(ctx, [tipX, tipY, tipX + side * 0.5, tipY + 1.8], 0.7, colours.line);
  }

  function eye(ctx, x, y, look, p, colours) {
    if (p.happy > 0.5) {
      line(ctx, [x - 1.35, y - 0.6, x, y + 0.8, x + 1.35, y - 0.6], 0.9, colours.ink);
    } else if (p.eye < 0.2) {
      line(ctx, [x - 1.35, y + 0.35, x, y - 0.45, x + 1.35, y + 0.35], 0.9, colours.ink);
    } else {
      const open = p.eye;
      oval(ctx, x, y, 1.55, 2.05 * open, colours.ink, null);
      oval(ctx, x, y, 1.15, 1.6 * open, colours.eye, null);
      oval(
        ctx,
        x + look.x * 0.3,
        y + look.y * 0.3,
        0.4 + 0.55 * p.pupil,
        1.3 * open,
        colours.ink,
        null,
      );
      if (open > 0.6) {
        oval(ctx, x - 0.5, y + 0.75, 0.52, 0.52, "#ffffff", null);
        ctx.globalAlpha = 0.8;
        oval(ctx, x + 0.55, y - 0.7, 0.3, 0.3, "#ffffff", null);
        ctx.globalAlpha = 1;
      }
    }
  }

  // An ear flicks back for a moment every few seconds.
  function earFlick(time) {
    return Math.pow(Math.max(0, Math.sin(time * 1.3 + 1.7 * Math.sin(time * 0.37))), 24);
  }

  function head(ctx, p, look, colours, time) {
    ctx.save();
    ctx.translate(p.headX, p.headY);
    ctx.rotate(p.tilt);
    ear(ctx, -1, p.ear, colours);
    ear(ctx, 1, p.ear + 0.7 * earFlick(time), colours);
    // Cheek fluff shares the head's outline, so it is drawn under the head with its own gap.
    const fluffTip = 5.9 + 1.8 * colours.shape.cheekFluff;
    const cheek = (side) => [side * 5.4, -0.4, side * fluffTip, -2.7, side * 4.8, -4];
    for (const side of [-1, 1]) shape(ctx, cheek(side), colours.body, colours.outline);
    oval(ctx, 0, 0, 6.6, 5.8, colours.body, colours.outline);
    for (const side of [-1, 1]) {
      shape(ctx, cheek(side), colours.body, null);
      if (colours.stripes) {
        line(ctx, [side * 6.3, -1.2, side * 4.9, -1.5], 0.6, colours.marking);
        line(ctx, [side * 6.5, -2.5, side * 5, -2.6], 0.6, colours.marking);
      }
    }
    const faceX = look.x * 1.3;
    const faceY = look.y * 0.8;
    const browX = faceX * 0.5;
    if (colours.patches) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.6, 5.8, 0, 0, 2 * Math.PI);
      ctx.clip();
      for (const [x, y, width, height, fill] of colours.patches.head)
        oval(ctx, x, y, width, height, fill, null);
      ctx.restore();
    }
    for (const [x, bottom] of colours.stripes
      ? [
          [-1.5, 3.7],
          [0, 3],
          [1.5, 3.7],
        ]
      : []) {
      shape(
        ctx,
        [x + browX - 0.5, 5.4, x + browX + 0.5, 5.4, x + browX, bottom],
        colours.marking,
        null,
      );
    }
    oval(ctx, faceX * 0.9, -2.5 + faceY, 3, 2, colours.muzzle, null);
    ctx.globalAlpha = 0.6;
    oval(ctx, -4.4 + faceX * 0.5, -2.2 + faceY, 1.15, 0.75, colours.accent, null);
    oval(ctx, 4.4 + faceX * 0.5, -2.2 + faceY, 1.15, 0.75, colours.accent, null);
    ctx.globalAlpha = 1;
    eye(ctx, -2.8 + faceX, 0.1 + faceY, look, p, colours);
    eye(ctx, 2.8 + faceX, 0.1 + faceY, look, p, colours);
    const noseX = faceX * 1.1;
    const noseY = -1.7 + faceY;
    shape(
      ctx,
      [noseX - 0.85, noseY, noseX + 0.85, noseY, noseX, noseY - 0.95],
      colours.accent,
      null,
    );
    if (p.happy > 0.5) {
      // A happy kitty's mouth is open, with a tongue.
      oval(ctx, noseX, noseY - 1.85, 1, 0.8, colours.ink, null);
      oval(ctx, noseX, noseY - 2.15, 0.6, 0.4, colours.accent, null);
    } else {
      line(
        ctx,
        [
          noseX - 1.2,
          noseY - 1.35,
          noseX - 0.6,
          noseY - 1.85,
          noseX,
          noseY - 1.3,
          noseX + 0.6,
          noseY - 1.85,
          noseX + 1.2,
          noseY - 1.35,
        ],
        0.4,
        colours.line,
      );
    }
    ctx.globalAlpha = 0.75;
    const twitch = 0.25 * Math.sin(time * 2.3);
    for (const side of [-1, 1]) {
      const rootX = noseX + side * 2.6;
      line(ctx, [rootX, noseY - 0.5, side * 9.6, -0.4 + faceY + twitch], 0.42, colours.whisker);
      line(ctx, [rootX, noseY - 0.9, side * 10, -2.4 + faceY], 0.42, colours.whisker);
      line(ctx, [rootX, noseY - 1.3, side * 9.4, -4.2 + faceY - twitch], 0.42, colours.whisker);
    }
    ctx.globalAlpha = 1;
    if (colours.accessory === "hat") hat(ctx, colours, time);
    ctx.restore();
  }

  // Draws the kitty onto a canvas that has one pixel per dot. `unit` is dots per kitty unit and
  // `floorRow` the canvas row of the floor.
  function draw(ctx, cat, unit, floorRow, colours, time) {
    const p = cat.pose;
    const shadow = Math.max(0, 1 - cat.y / 30);
    ctx.setTransform(unit, 0, 0, -unit, cat.x * unit, floorRow);
    ctx.globalAlpha = 0.55 * shadow;
    oval(ctx, 0, -0.2, 9 + 3 * shadow, 1.3, colours.shadow, null);
    ctx.globalAlpha = 1;

    // `turn` eases from -1 to 1 when the kitty turns round, so it swings through instead of
    // flipping; it is kept away from zero, where the kitty would vanish.
    const turn =
      Math.abs(cat.turn) < THINNEST_TURN ? THINNEST_TURN * (cat.turn < 0 ? -1 : 1) : cat.turn;
    ctx.setTransform(unit * turn, 0, 0, -unit, cat.x * unit, floorRow - cat.y * unit);
    ctx.translate(0, PITCH_CENTRE_Y);
    ctx.rotate(p.pitch);
    ctx.translate(0, -PITCH_CENTRE_Y);

    const breathing = p.bodyRadius * colours.shape.bodyWidth + BREATH_DEPTH * Math.sin(time * 2.2);
    tail(ctx, p, time, colours, Math.abs(p.pitch) < 0.01 ? -cat.y : -Infinity);
    leg(ctx, p.shoulderX + 0.3, p.shoulderY - 1.2, p.frontFarX, p.frontFarY, colours, false);
    leg(ctx, p.hipX - 0.3, p.hipY - 1.2, p.hindFarX, p.hindFarY, colours, false);
    if (colours.accessory === "wings") wings(ctx, p, cat.y > 0, colours, time);
    body(ctx, p, breathing, colours);
    leg(ctx, p.hipX - 0.3, p.hipY - 1.2, p.hindNearX, p.hindNearY, colours, true);
    if (p.haunch > 0.05) {
      oval(
        ctx,
        p.hipX + 0.6,
        p.hipY - 0.2,
        5.4 * p.haunch,
        4.7 * p.haunch,
        colours.body,
        colours.outline,
      );
      if (colours.stripes) {
        line(
          ctx,
          [p.hipX - 1.6, p.hipY + 3.4 * p.haunch, p.hipX + 0.2, p.hipY + 1.2 * p.haunch],
          0.9,
          colours.marking,
        );
        line(
          ctx,
          [p.hipX + 0.6, p.hipY + 4 * p.haunch, p.hipX + 2, p.hipY + 2 * p.haunch],
          0.9,
          colours.marking,
        );
      }
      if (colours.patches && colours.patches.haunch) {
        oval(
          ctx,
          p.hipX + 0.2,
          p.hipY + 0.6,
          3.2 * p.haunch,
          2.6 * p.haunch,
          colours.patches.haunch,
          null,
        );
      }
    }
    collar(ctx, p, colours);
    leg(ctx, p.shoulderX + 0.3, p.shoulderY - 1.2, p.frontNearX, p.frontNearY, colours, true);
    head(ctx, p, cat.look, colours, time);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  return { pose, gait, approach, draw };
})();
