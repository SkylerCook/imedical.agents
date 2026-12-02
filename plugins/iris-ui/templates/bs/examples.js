"use strict";
var uiExample = (function () {
    var rows = [
        {id:"A001", name:"申请单一", category:"常规", status:"待处理"},
        {id:"A002", name:"申请单二", category:"复核", status:"待处理"},
        {id:"A003", name:"申请单三", category:"常规", status:"已处理"}
    ];
    function records() {
        return exampleParams.get("state") === "empty" ? [] : rows.map(function (row) { return $.extend({}, row); });
    }
    function openPage(name) {
        location.href = name + ".html?theme=" + window.HISUIStyleCode;
    }
    function columns() {
        return [{field:"id",title:"编号",width:90}, {field:"name",title:"名称",width:170},
            {field:"category",title:"分类",width:100}, {field:"status",title:"状态",width:100}];
    }
    function gridOptions() {
        return {fit:true,fitColumns:true,rownumbers:true,striped:true,border:false,
            singleSelect:true,pagination:true,pageSize:10,pageList:[10],columns:[columns()],data:records()};
    }
    function dialogOptions(title, width, height) {
        var dialog;
        function sizeWithinViewport() {
            var edge = 20;
            return {
                width: Math.min(width, document.documentElement.clientWidth - 2 * edge),
                height: Math.min(height, document.documentElement.clientHeight - 2 * edge)
            };
        }
        function fit() {
            dialog.dialog("resize", sizeWithinViewport()).dialog("center");
        }
        function stopFitting() {
            window.removeEventListener("resize", fit);
        }
        return $.extend(sizeWithinViewport(), {
            title: title, modal: true, closed: false, resizable: true,
            onOpen: function () {
                dialog = $(this);
                fit();
                window.addEventListener("resize", fit);
            },
            onClose: stopFitting,
            onDestroy: stopFitting
        });
    }
    function result(text) { $.messager.alert("提示", text, "info"); }
    return {records:records, columns:columns, gridOptions:gridOptions, dialogOptions:dialogOptions,
        result:result, openPage:openPage};
}());


// HISUI consumes the native linkbutton click. Keep the associated form's validation and submit/reset callbacks.
$(function () {
    $("button.hisui-linkbutton[type=submit]").on("click", function (event) {
        event.preventDefault();
        if (this.form && !$(this).linkbutton("options").disabled) this.form.requestSubmit();
    });
    $("button.hisui-linkbutton[type=reset]").on("click", function (event) {
        event.preventDefault();
        if (this.form && !$(this).linkbutton("options").disabled) this.form.reset();
    });
});
