const DIFF_COMMENT = "diff comment";

const WHERE = /^(.*:\d+(?:-\d+)?)(?: \((?:and )?removed lines[^)]*\))?$/;

const diffCommentLabel = (said) => {
  const first = String(said).split("\n")[0];
  return (first.match(WHERE)?.[1] || first).split("/").pop();
};

export { DIFF_COMMENT, diffCommentLabel };
