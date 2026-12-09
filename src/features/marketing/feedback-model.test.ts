import { describe, expect, it } from "vitest";
import { answerProblem, recordProblem } from "./feedback-checks";
import {
  answerBody,
  averageRating,
  bandShares,
  emptyAnswerForm,
  emptyRecordForm,
  npsText,
  percentOf,
  ratingRows,
  recordBody,
  responseRateText,
} from "./feedback-model";

const ID = "01a27000-0000-7000-8000-000000000001";
const BRANCH = "01a27000-0000-7000-8000-000000000002";

describe("feedback summary", () => {
  it("signs the score", () => {
    expect(npsText(null)).toBe("—");
    expect(npsText(42)).toBe("+42");
    expect(npsText(-8)).toBe("−8");
    expect(npsText(0)).toBe("0");
  });

  it("rounds shares half up", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(1, 8)).toBe(13);
    expect(percentOf(0, 0)).toBe(0);
    expect(
      bandShares({ promoters: 2, passives: 1, detractors: 1, npsResponses: 4 }).map(
        (row) => row.percent,
      ),
    ).toEqual([50, 25, 25]);
  });

  it("reads the response rate and the stars", () => {
    expect(responseRateText({ requestsSent: 0, requestsAnswered: 0 })).toBe(
      "No feedback links sent in this period",
    );
    expect(responseRateText({ requestsSent: 40, requestsAnswered: 12 })).toBe(
      "12 of 40 answered (30%)",
    );
    expect(ratingRows([0, 0, 1, 1, 2]).map((row) => [row.stars, row.count, row.percent])).toEqual([
      [5, 2, 50],
      [4, 1, 25],
      [3, 1, 25],
      [2, 0, 0],
      [1, 0, 0],
    ]);
    expect(averageRating([0, 0, 1, 1, 2])).toBe("4.3");
    expect(averageRating([0, 0, 0, 0, 0])).toBeNull();
  });
});

describe("answers", () => {
  it("needs a score, a rating or a comment", () => {
    expect(answerProblem(emptyAnswerForm())).toBe("Give a score, a rating or a comment");
    expect(answerProblem({ ...emptyAnswerForm(), comment: "   " })).toBe(
      "Give a score, a rating or a comment",
    );
    expect(answerProblem({ ...emptyAnswerForm(), nps: 0 })).toBeNull();
    expect(answerBody({ nps: 9, rating: null, comment: " Friendly staff " })).toEqual({
      nps: 9,
      rating: null,
      comment: "Friendly staff",
    });
  });

  it("records staff feedback for the branch", () => {
    expect(recordProblem(emptyRecordForm(), ID, BRANCH)).toBe(
      "Give a score, a rating or a comment",
    );
    expect(recordBody({ ...emptyRecordForm(), rating: 4 }, ID, BRANCH)).toEqual({
      id: ID,
      branchId: BRANCH,
      customerId: null,
      saleId: null,
      source: "staff",
      nps: null,
      rating: 4,
      comment: null,
    });
  });
});
