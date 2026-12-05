import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  branchFor,
  channelProblem,
  desktopEntry,
  displayName,
  flatpakId,
  launcherScript,
  preReleaseMetainfo,
} from "./lib/channel.mjs";

describe("pre-release identity", () => {
  it("gives every pre-release channel its own id and leaves stable alone", () => {
    assert.equal(flatpakId("desk", "stable"), "run.suite.desk");
    assert.equal(flatpakId("desk", "slop"), "run.suite.slop.desk");
    assert.equal(flatpakId("desk", "nightly"), "run.suite.nightly.desk");
    assert.equal(flatpakId("desk", "preview"), "run.suite.preview.desk");
    assert.equal(branchFor("stable"), "master");
    assert.equal(branchFor("nightly"), "nightly");
    assert.equal(branchFor("preview"), "preview");
    assert.equal(displayName("Suite Desk", "slop"), "Suite Desk (slop)");
    assert.equal(displayName("Suite Desk", "stable"), "Suite Desk");
  });

  it("keeps the four ids distinct, so every channel is its own install", () => {
    const ids = ["stable", "slop", "nightly", "preview"].map((channel) =>
      flatpakId("desk", channel),
    );
    assert.deepEqual(ids, [
      "run.suite.desk",
      "run.suite.slop.desk",
      "run.suite.nightly.desk",
      "run.suite.preview.desk",
    ]);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("refuses a channel it does not know, including the retired names", () => {
    assert.equal(channelProblem("slop"), null);
    assert.equal(channelProblem("nightly"), null);
    assert.equal(channelProblem("preview"), null);
    assert.equal(channelProblem("stable"), null);
    assert.match(channelProblem("canary"), /unknown channel/u);
    assert.match(channelProblem("beta"), /unknown channel/u);
    assert.throws(() => flatpakId("desk", "canary"), /unknown channel/u);
    assert.throws(() => flatpakId("desk", "beta"), /unknown channel/u);
  });

  it("keeps the pre-release desktop entry visible without MIME or scheme handlers", () => {
    const entry = desktopEntry({
      id: "run.suite.slop.desk",
      name: "Suite Desk (slop)",
      comment: "Your suites, on your own disk",
      categories: "Office;Utility;",
    });
    assert.match(entry, /^Exec=run\.suite\.slop\.desk %U$/mu);
    assert.match(entry, /^Icon=run\.suite\.slop\.desk$/mu);
    assert.match(entry, /^NoDisplay=false$/mu);
    assert.doesNotMatch(entry, /^MimeType=/mu);
    assert.doesNotMatch(entry, /x-scheme-handler/u);
  });

  it("names the wrapper and AppStream record for the pre-release id", () => {
    assert.match(
      launcherScript({
        id: "run.suite.slop.desk",
        folder: "desk",
        binary: "suite",
      }),
      /exec zypak-wrapper\.sh \/app\/desk\/suite/u,
    );
    const metainfo = preReleaseMetainfo(
      "<component><id>run.suite.desk</id><name>Suite Desk</name>" +
        '<launchable type="desktop-id">run.suite.desk.desktop</launchable></component>',
      { stableId: "run.suite.desk", id: "run.suite.slop.desk", name: "Suite Desk (slop)" },
    );
    assert.match(metainfo, /<id>run\.suite\.slop\.desk<\/id>/u);
    assert.match(metainfo, /<name>Suite Desk \(slop\)<\/name>/u);
    assert.match(metainfo, /run\.suite\.slop\.desk\.desktop/u);
  });
});
