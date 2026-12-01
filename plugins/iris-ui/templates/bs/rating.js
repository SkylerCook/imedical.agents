"use strict";
$(function () {
    var editor = $("#ratingEditor");
    if (!editor.length) return;

    var ratingsByRound = {};
    var currentRound;
    var otherRatings;
    var fields = $("#ratingFields .score-options");
    var remark = $("#ratingRemark");
    var history = $("#ratingHistory").dialog($.extend(uiExample.dialogOptions("历史评价", 640, 320), {
        closed: true
    }));
    var historyGrid = $("#historyGrid").datagrid({
        fit: true, fitColumns: true, singleSelect: true, striped: true, rownumbers: true, border: false,
        columns: [[
            {field: "round", title: "轮次", width: 45},
            {field: "efficiency", title: "处理效率", width: 65},
            {field: "quality", title: "完成质量", width: 65},
            {field: "service", title: "服务体验", width: 65},
            {field: "remark", title: "补充说明", width: 180, formatter: function (value) {
                return $("<span>").text(value).html();
            }}
        ]]
    });

    function openRating(round) {
        currentRound = round;
        var current = ratingsByRound[round] || {};
        otherRatings = Object.keys(ratingsByRound).filter(function (key) {
            return key !== round;
        }).map(function (key) { return ratingsByRound[key]; });
        history.dialog("close");
        historyGrid.datagrid("loadData", []);
        fields.each(function () {
            var field = this.id;
            var initial = current[field] || 4;
            $(this).keywords({
                singleSelect: true, notTrans: true,
                items: [1, 2, 3, 4, 5].map(function (score) {
                    return {id: field + score, text: String(score), value: score, selected: score === initial};
                })
            });
        });
        remark.val(current.remark || "");
        $("#showHistory").linkbutton(otherRatings.length ? "enable" : "disable");
        editor.dialog("setTitle", "第" + round + "轮评价").dialog("open");
        // Match the rendered first line, including the textarea's top border and padding.
        var style = getComputedStyle(remark[0]);
        var form = document.getElementById("ratingFields");
        form.style.setProperty("--remark-inset", (parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop)) + "px");
        form.style.setProperty("--remark-line-height", style.lineHeight);
    }

    editor.dialog($.extend(uiExample.dialogOptions("服务评价", 520, 430), {
        closed: true, closable: false, buttons: "#ratingActions"
    }));
    $("[data-rating-round]").on("click", function (event) {
        event.preventDefault();
        openRating(this.dataset.ratingRound);
    });
    $("#discardRating").on("click", function () { editor.dialog("close"); });
    $("#showHistory").on("click", function () {
        if (!otherRatings.length) return;
        history.dialog("open");
        historyGrid.datagrid("loadData", otherRatings);
        historyGrid.datagrid("resize");
    });
    $("#saveRating").on("click", function () {
        var entry = {round: "第" + currentRound + "轮", remark: remark.val()};
        fields.each(function () {
            entry[this.id] = $(this).keywords("getSelected")[0].value;
        });
        ratingsByRound[currentRound] = entry;
        editor.dialog("close");
    });
    openRating("一");
});
